"""
Сообщения гостю по ходу брони: кто, когда и что получает.

Тексты живут в `guest_messages.py` — их правит отель. Здесь решается, когда
их отправлять и кому.

Два источника поводов.

**Событие от Exely.** Бронь создали или отменили — уведомление уже лежит в
таблице `exely_events` с пометкой `handled = false`. Отвечаем сразу.

**Календарь.** «Завтра заезд» и «вчера выезд» никакое событие не присылает —
это надо считать по датам самих броней. Раз в день проходим по известным
броням и смотрим, у кого завтра заезд, а у кого вчера был выезд.

Что здесь решается, кроме самой отправки.

**Одно сообщение на повод.** Пометка `handled` ставится ДО отправки. Если
отправка сорвётся, гость останется без сообщения — это неприятно. Если не
ставить, при повторном запуске он получит второе такое же — это хуже:
WhatsApp считает повторы спамом и блокирует номер отеля.

**Ночь различает два вида сообщений, а не запрещает всё подряд.**

Ответ на действие гостя уходит немедленно, в любое время суток. Забронировал
в три часа ночи — значит не спит и ждёт подтверждения именно сейчас;
придержать его до утра было бы хуже, чем прислать.

Напоминания, время которых выбираем мы («завтра заезд», «оставьте отзыв»),
ждут дня. Их польза от часа не зависит, а разбудить ими гостя — верный
способ получить жалобу вместо отзыва.

Сам консьерж ночного ограничения не имеет вовсе: на вопрос гостя он
отвечает круглосуточно.

**Без телефона не отправляем.** Бронь могли завести на стойке или с
агрегатора, где номера нет. Молча пропускаем — писать некуда.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .almaty import now as hotel_now, today as hotel_today
from .booking_system.exely_api import _as_date, _first
from .channels.whatsapp import WhatsAppChannel, WhatsAppError, for_whatsapp
from .channels.flow import CHANNEL as WA_CHANNEL
from .db import DialogMessage, ExelyEvent
from .dialogs import HOTEL_NOTE_MARK
from .guest_messages import (
    AFTER_DEPARTURE,
    BEFORE_ARRIVAL,
    EVENT_MESSAGES,
    for_guest,
    render,
    review_url,
)

logger = logging.getLogger(__name__)

#: Часы, когда можно писать гостю (время Алматы).
QUIET_BEFORE = 9
QUIET_AFTER = 21

#: Насколько глубоко в прошлое смотрим на календарные поводы. Больше недели
#: назад напоминать не о чем, а перебирать всю историю каждый день незачем.
LOOKBACK_DAYS = 30


@dataclass
class Planned:
    """Одно готовое к отправке сообщение."""

    phone: str
    text: str
    reason: str
    event_id: int | None = None
    #: Все брони, о которых сообщение (у гостя их бывает две на один день).
    numbers: tuple[str, ...] = ()
    #: Что дописать в историю разговора перед текстом: дата заезда словами
    #: из «завтра» — иначе бот переспрашивал «на какое число?».
    history_note: str = ""


def quiet_hours(hour: int | None = None) -> bool:
    """Сейчас ночь и писать не надо?"""
    current = hotel_now().hour if hour is None else hour
    return current < QUIET_BEFORE or current >= QUIET_AFTER


def _facts(event: ExelyEvent) -> dict[str, Any]:
    """Разобрать сохранённое тело уведомления."""
    try:
        payload = json.loads(event.payload or "{}")
    except ValueError:
        return {}
    if not isinstance(payload, dict):
        return {}
    # У Exely полезное лежит то на верхнем уровне, то под ключом booking.
    inner = payload.get("booking") or payload.get("reservation")
    return inner if isinstance(inner, dict) else payload


def _guest_name(data: dict[str, Any]) -> str:
    """Имя для обращения — одно слово.

    Обращаться «Иванов Иван Иванович, спасибо за бронирование» нельзя, это
    звучит как повестка. Берём firstName, если он пришёл отдельным полем, а
    из слитного имени — первое слово: в «Пётр Тестов» имя стоит первым.
    """
    for key in ("guest", "customer", "mainGuest"):
        who = data.get(key)
        if not isinstance(who, dict):
            continue
        first = who.get("firstName")
        if first:
            return str(first).strip().split()[0]
        whole = _first(who, "fullName", "name")
        if whole:
            return str(whole).strip().split()[0]
    return ""


def _dates(data: dict[str, Any]) -> tuple[date | None, date | None]:
    check_in = _as_date(_first(data, "arrivalDate", "checkInDate", "checkIn", "startDate"))
    check_out = _as_date(_first(data, "departureDate", "checkOutDate", "checkOut", "endDate"))
    if check_in and check_out:
        return check_in, check_out
    stays = data.get("roomStays")
    if isinstance(stays, list):
        ins = [d for s in stays if isinstance(s, dict)
               for d in [_as_date(_first(s, "arrivalDate", "checkInDate", "checkIn"))] if d]
        outs = [d for s in stays if isinstance(s, dict)
                for d in [_as_date(_first(s, "departureDate", "checkOutDate", "checkOut"))] if d]
        return (min(ins) if ins else check_in, max(outs) if outs else check_out)
    return check_in, check_out


def _room_name(data: dict[str, Any]) -> str:
    """Название категории из брони.

    Лежит внутри roomStays[].roomType и приходит то строкой, то объектом с
    именем. Не нашли — возвращаем пусто: шаблон переживёт, а выдумывать
    категорию за отель нельзя.
    """
    stays = data.get("roomStays")
    if not isinstance(stays, list):
        return ""
    for stay in stays:
        if not isinstance(stay, dict):
            continue
        room = stay.get("roomType")
        if isinstance(room, dict):
            name = _first(room, "name", "title", "displayName")
            if name:
                return str(name)
        elif isinstance(room, str) and not room.isdigit():
            return room
    return ""


def _values(event: ExelyEvent, settings: Any) -> dict[str, Any]:
    """Подстановки для шаблона."""
    data = _facts(event)
    check_in, check_out = _dates(data)
    nights = (check_out - check_in).days if check_in and check_out else 0
    return {
        "name": _guest_name(data),
        "number": event.booking_number,
        "check_in": check_in.strftime("%d.%m") if check_in else "",
        "check_out": check_out.strftime("%d.%m") if check_out else "",
        "nights": nights or "",
        # Категория приходит в скобках и с ведущим пробелом или не приходит
        # вовсе: так пустое значение не оставляет в тексте висячих запятых.
        "room": f" ({_room_name(data)})" if _room_name(data) else "",
        "phone": getattr(settings, "hotel_phone", "") or "+7 (777) 531-00-09",
        "check_in_time": "14:00",
        "review_url": review_url(event.guest_phone or ""),
    }


async def plan_from_events(session: AsyncSession, settings: Any) -> list[Planned]:
    """Что отправить по свежим уведомлениям Exely."""
    rows = (
        await session.execute(
            select(ExelyEvent)
            .where(ExelyEvent.handled.is_(False))
            .order_by(ExelyEvent.id)
            .limit(50)
        )
    ).scalars().all()

    planned: list[Planned] = []
    for event in rows:
        template = EVENT_MESSAGES.get(event.kind.strip().casefold().replace(" ", ""))
        if not template:
            # Событие нам не интересно (заезд, выезд, смена комнаты).
            # Помечаем обработанным, иначе оно будет всплывать вечно.
            event.handled = True
            continue
        if not event.guest_phone:
            logger.info("Событие %s без телефона — писать некуда", event.id)
            event.handled = True
            continue
        values = _values(event, settings)
        # Без дат сообщение вырождается в «Бронь X:, заезд, выезд .» —
        # такое гостю слать нельзя. Значит уведомление пришло в форме, под
        # которую разбор не написан: помечаем обработанным и сообщаем в лог,
        # чтобы поправить разбор по живому примеру.
        if not values["check_in"] or not values["check_out"]:
            logger.warning(
                "Событие %s (%s): в теле нет дат — сообщение не собрать, "
                "проверь разбор под реальный формат Exely",
                event.id, event.booking_number,
            )
            event.handled = True
            continue

        planned.append(
            Planned(
                phone=event.guest_phone,
                text=render(for_guest(template, event.guest_phone or ""), **values),
                reason=f"{event.kind} по броне {event.booking_number}",
                event_id=event.id,
            )
        )
    return planned


async def plan_from_calendar(session: AsyncSession, settings: Any) -> list[Planned]:
    """Напоминания, которые считаются по датам, а не приходят событием.

    Опираемся на брони, о которых знаем из уведомлений: завтрашний заезд и
    вчерашний выезд. Пометка о том, что напоминание уже ушло, хранится в том
    же `event_key` — отдельной таблицы под это заводить не стали, поводов
    два на бронь.
    """
    today = hotel_today()
    since = today - timedelta(days=LOOKBACK_DAYS)

    rows = (
        await session.execute(
            select(ExelyEvent)
            .where(ExelyEvent.created_at >= since)
            .where(ExelyEvent.booking_number != "")
            .order_by(ExelyEvent.id.desc())
            .limit(500)
        )
    ).scalars().all()

    # Одна бронь — одно последнее состояние. Отменённые пропускаем.
    latest: dict[str, ExelyEvent] = {}
    cancelled: set[str] = set()
    for event in rows:
        kind = event.kind.strip().casefold()
        if "cancel" in kind:
            cancelled.add(event.booking_number)
        latest.setdefault(event.booking_number, event)

    already = {
        e.event_key for e in rows if e.event_key.startswith(("напоминание:", "отзыв:"))
    }

    planned: list[Planned] = []
    for number, event in latest.items():
        if number in cancelled or not event.guest_phone:
            continue
        data = _facts(event)
        check_in, check_out = _dates(data)
        values = _values(event, settings)

        if check_in == today + timedelta(days=1) and f"напоминание:{number}" not in already:
            planned.append(Planned(event.guest_phone,
                                   render(for_guest(BEFORE_ARRIVAL, event.guest_phone), **values),
                                   f"завтра заезд по броне {number}"))
        if check_out == today - timedelta(days=1) and f"отзыв:{number}" not in already:
            planned.append(Planned(event.guest_phone,
                                   render(for_guest(AFTER_DEPARTURE, event.guest_phone), **values),
                                   f"вчера выезд по броне {number}"))
    return planned


#: Статусы брони, по которым гостю писать нельзя.
CANCELLED = {"cancelled", "canceled", "declined", "rejected", "noshow", "no_show"}


async def plan_from_bookings(session: AsyncSession, settings: Any) -> list[Planned]:
    """«Завтра ждём» — по перенесённым броням, у которых есть телефон гостя.

    До 2026-10-28 писать было некому: уведомления Exely телефона не несут, а
    Read Reservation API его не отдаёт. Телефон теперь берётся из PMS API
    (booking_sync.fill_contacts). У броней с Booking.com его нет — им не пишем.
    """
    from .db import ExelyBooking  # noqa: PLC0415

    завтра = hotel_today() + timedelta(days=1)
    rows = list((
        await session.execute(
            select(ExelyBooking)
            .where(ExelyBooking.check_in == завтра)
            .where(ExelyBooking.guest_phone != "")
        )
    ).scalars().all())
    if not rows:
        return []
    ключи = {f"напоминание:{r.number}" for r in rows}
    уже = set((await session.execute(
        select(ExelyEvent.event_key).where(ExelyEvent.event_key.in_(ключи)))).scalars().all())
    # Свои номера — не гости: тестовые брони отеля на телефон ресепшена.
    свои = {*getattr(settings, "lead_notify_numbers", []), *getattr(settings, "corp_notify_numbers", [])}

    # Две брони на один телефон — одно сообщение: 2026-10-30 гостья получила
    # два одинаковых «завтра ждём» подряд, по брони на каждый номер.
    по_телефону: dict[str, list[Any]] = {}
    for r in rows:
        статус = str(r.status or "").strip().casefold().replace(" ", "").replace("-", "_")
        if статус in CANCELLED or f"напоминание:{r.number}" in уже or r.guest_phone in свои:
            continue
        по_телефону.setdefault(r.guest_phone, []).append(r)

    planned: list[Planned] = []
    for телефон, брони in по_телефону.items():
        первая = брони[0]
        номера = tuple(b.number for b in брони)
        values = {
            "name": первая.first_name or первая.guest_name or "Здравствуйте",
            "number": ", ".join(номера),
            "check_in_time": "14:00",
            "phone": getattr(settings, "hotel_phone", "") or "+7 (777) 531-00-09",
        }
        planned.append(Planned(
            телефон, render(for_guest(BEFORE_ARRIVAL, телефон), **values),
            f"завтра заезд по броне {номера[-1]}", numbers=номера,
            history_note=f"(заезд {завтра:%d.%m.%Y}, бронь {', '.join(номера)}) "))
    return planned


async def plan_reviews_from_bookings(session: AsyncSession, settings: Any) -> list[Planned]:
    """Просьба об отзыве на следующий день после выезда — по перенесённым броням.

    До 2026-12-05 просьба считалась только по уведомлениям Exely
    (plan_from_calendar), а в них телефона гостя нет: «завтра ждём» с 28.10
    уходило по броням с телефоном из PMS API, а отзыв за месяц не ушёл ни
    разу. Здесь — тот же источник, что у «завтра ждём».
    """
    from .db import ExelyBooking  # noqa: PLC0415

    вчера = hotel_today() - timedelta(days=1)
    rows = list((
        await session.execute(
            select(ExelyBooking)
            .where(ExelyBooking.check_out == вчера)
            .where(ExelyBooking.guest_phone != "")
        )
    ).scalars().all())
    if not rows:
        return []
    ключи = {f"отзыв:{r.number}" for r in rows}
    уже = set((await session.execute(
        select(ExelyEvent.event_key).where(ExelyEvent.event_key.in_(ключи)))).scalars().all())
    свои = {*getattr(settings, "lead_notify_numbers", []), *getattr(settings, "corp_notify_numbers", [])}

    # Две брони на один телефон — одна просьба: два одинаковых сообщения
    # подряд — то, за что WhatsApp блокирует номера.
    по_телефону: dict[str, list[Any]] = {}
    for r in rows:
        статус = str(r.status or "").strip().casefold().replace(" ", "").replace("-", "_")
        if статус in CANCELLED or f"отзыв:{r.number}" in уже or r.guest_phone in свои:
            continue
        по_телефону.setdefault(r.guest_phone, []).append(r)

    planned: list[Planned] = []
    for телефон, брони in по_телефону.items():
        первая = брони[0]
        номера = tuple(b.number for b in брони)
        values = {
            "name": первая.first_name or первая.guest_name or "Здравствуйте",
            "number": ", ".join(номера),
            "review_url": review_url(телефон),
        }
        planned.append(Planned(
            телефон, render(for_guest(AFTER_DEPARTURE, телефон), **values),
            f"вчера выезд по броне {номера[-1]}", numbers=номера,
            history_note=f"(выезд {вчера:%d.%m.%Y}, бронь {', '.join(номера)}) "))
    return planned


async def run(session: AsyncSession, settings: Any, *, dry_run: bool = False) -> dict[str, Any]:
    """Разобрать поводы и отправить сообщения."""
    planned = await plan_from_events(session, settings)

    # Бронь, созданная накануне заезда, попадает сразу в оба списка: и
    # «спасибо за бронирование», и «завтра ждём». Гость получил бы два
    # сообщения подряд — ровно то, за что WhatsApp блокирует номера.
    # Подтверждение важнее: в нём все детали, включая завтрашнюю дату.
    just_confirmed = {p.reason.split()[-1] for p in planned}
    night = quiet_hours()
    postponed = 0
    календарь = await plan_from_calendar(session, settings)
    по_календарю = {p.reason for p in календарь}
    календарь += [p for p in await plan_from_bookings(session, settings)
                  if p.reason not in по_календарю]
    календарь += [p for p in await plan_reviews_from_bookings(session, settings)
                  if p.reason not in по_календарю]
    for item in календарь:
        if item.reason.split()[-1] in just_confirmed:
            logger.info("Пропускаю «%s»: подтверждение брони уже уходит", item.reason)
            continue
        if night:
            # Напоминание никуда не денется: пометка о нём ставится только
            # при отправке, значит утренний запуск подхватит его снова.
            postponed += 1
            continue
        planned.append(item)

    if postponed:
        logger.info("Ночь: %d напоминаний отложено до утра", postponed)
    await session.commit()

    if dry_run:
        # Отложенные показываем и здесь. Без этого проверка вхолостую ночью
        # выглядит так, будто напоминаний нет вовсе, — а они есть, просто
        # ждут утра.
        return {
            "dry_run": True,
            "hour": hotel_now().hour,
            "postponed": postponed,
            "planned": [{"phone": p.phone[-4:], "reason": p.reason, "text": p.text}
                        for p in planned],
        }

    if not planned:
        return {"sent": 0, "note": "поводов нет",
                "postponed": postponed, "hour": hotel_now().hour}

    try:
        channel = WhatsAppChannel(settings.green_api_id, settings.green_api_token)
    except WhatsAppError as error:
        logger.warning("Рассылка невозможна: %s", error)
        return {"sent": 0, "error": str(error)}

    sent = 0
    for item in planned:
        # Пометка ДО отправки: повтор хуже пропуска (см. заголовок модуля).
        if item.event_id is not None:
            event = await session.get(ExelyEvent, item.event_id)
            if event:
                event.handled = True
        else:
            for номер in item.numbers or (item.reason.split()[-1],):
                session.add(ExelyEvent(
                    event_key=("напоминание:" if "заезд" in item.reason else "отзыв:") + номер,
                    kind="lifecycle",
                    booking_number=номер,
                    guest_phone=item.phone,
                    payload="",
                    handled=True,
                ))
        await session.commit()

        чат = f"{''.join(c for c in item.phone if c.isdigit())}@c.us"
        try:
            await channel.send(чат, for_whatsapp(item.text))
            sent += 1
            logger.info("Отправлено: %s", item.reason)
            # В историю разговора — чтобы бот понял ответ гостя «будем к 10»
            # и передал его стойке, а не переспрашивал, о чём речь.
            session.add(DialogMessage(channel=WA_CHANNEL, chat_id=чат, role="assistant",
                                      content=HOTEL_NOTE_MARK + item.history_note + item.text))
            await session.commit()
        except WhatsAppError as error:
            logger.warning("Не отправилось (%s): %s", item.reason, error)

    return {"sent": sent, "planned": len(planned), "postponed": postponed}
