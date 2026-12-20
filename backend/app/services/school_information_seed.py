"""Initial verified client content seeding and payload validation for School Information."""

import json
import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import SessionFactory
from app.models.content_record import ContentRecord

logger = logging.getLogger(__name__)

SCHOOL_INFO_RECORD_KEYS: dict[str, str] = {
    "nursery": "school-info.nursery",
    "higher-secondary": "school-info.higher-secondary",
}

INITIAL_SCHOOL_INFORMATION: dict[str, dict[str, Any]] = {
    "school-info.nursery": {
        "timings": [
            {
                "id": "np-t-1",
                "classLabel": "LKG & UKG",
                "timings": "8:45 AM – 2:00 PM",
            },
            {
                "id": "np-t-2",
                "classLabel": "I to V",
                "timings": "8:45 AM – 2:45 PM",
            },
        ],
        "timingsNote": "",
        "uniforms": [
            {
                "id": "np-u-1",
                "classLabel": "LKG TO V",
                "day": "MONDAY",
                "boys": [
                    "White Shirt",
                    "White Half Pant",
                    "Blue ID Card",
                    "Blue belt",
                    "White Shoe & Socks",
                ],
                "girls": [
                    "White Shirt",
                    "White Pinafore",
                    "Blue ID Card",
                    "Blue belt / White Ribbon",
                    "White Shoe / Socks",
                ],
            },
            {
                "id": "np-u-2",
                "classLabel": "LKG TO V",
                "day": "TUESDAY TO FRIDAY",
                "boys": [
                    "Checked Blue Shirt",
                    "Blue Half pant",
                    "Blue ID card",
                    "Blue Belt",
                    "Black Shoe & Black Socks",
                ],
                "girls": [
                    "Checked Blue Shirt",
                    "Blue Pinafore",
                    "Blue ID card",
                    "Blue Belt",
                    "Black Shoe & Black Socks",
                ],
            },
        ],
        "rules": [],
    },
    "school-info.higher-secondary": {
        "timings": [
            {
                "id": "hs-t-1",
                "classLabel": "6–9 & 11",
                "timings": "8:45 AM – 3:45 PM",
            },
            {
                "id": "hs-t-2",
                "classLabel": "10 & 12",
                "timings": "7:45 AM – 5:00 PM",
            },
        ],
        "timingsNote": "10 & 12 will have classes on all Saturdays except 2nd Saturday.",
        "uniforms": [
            {
                "id": "hs-u-1",
                "classLabel": "VI Std and VII Std",
                "day": "Monday",
                "boys": [
                    "White Shirt",
                    "White Half Pant",
                    "Belt",
                    "White Shoes & White Socks",
                ],
                "girls": [
                    "White Salwar",
                    "With White Overcoat",
                    "White Shoes",
                    "White Socks",
                ],
            },
            {
                "id": "hs-u-2",
                "classLabel": "VIII Std to XII Std",
                "day": "Monday",
                "boys": [
                    "White Shirt",
                    "White Fullpant",
                    "Belt",
                    "White Shoes & Socks",
                ],
                "girls": [
                    "White Salwar",
                    "White Overcoat",
                    "White Shoes & Socks",
                ],
            },
            {
                "id": "hs-u-3",
                "classLabel": "VI Std and VII Std",
                "day": "Tuesday, Thursday, Friday",
                "boys": [
                    "White Shirt",
                    "With Grey Half Pant",
                    "Belt",
                    "Black Shoes & Black Socks",
                ],
                "girls": [
                    "Grey Pant",
                    "White Top",
                    "Grey Overcoat",
                    "Black Shoes & Black Socks",
                ],
            },
            {
                "id": "hs-u-4",
                "classLabel": "XI Std and XII Std",
                "day": "Tuesday, Thursday, Friday",
                "boys": [
                    "White Shirt",
                    "With Grey Pant",
                    "Black Shoes & Black Socks",
                ],
                "girls": [
                    "Grey Pant",
                    "White Top",
                    "Grey Overcoat",
                    "Black Shoes & Black Socks",
                ],
            },
            {
                "id": "hs-u-5",
                "classLabel": "VI Std and VII Std",
                "day": "Wednesday",
                "boys": [
                    "White Half Pant",
                    "T-Shirts",
                    "White Shoes & White Socks",
                ],
                "girls": [
                    "White Pant",
                    "White Top",
                    "Sports Overcoat",
                    "White Shoes & White Socks",
                ],
            },
            {
                "id": "hs-u-6",
                "classLabel": "XI Std and XII Std",
                "day": "Wednesday",
                "boys": [
                    "White Pant",
                    "Sports T-Shirt",
                    "White Shoes & White Socks",
                ],
                "girls": [
                    "White Pant",
                    "White Top",
                    "Sports Overcoat",
                    "White Shoes & White Socks",
                ],
            },
        ],
        "rules": [
            {
                "id": "hs-r-1",
                "text": "Use respectful language. Be respectful to other students, friends, teachers and non-teaching staff.",
            },
            {
                "id": "hs-r-2",
                "text": "Maintain discipline in the assembly, games field and during lunch break.",
            },
            {
                "id": "hs-r-3",
                "text": "Behaviour during exams and tests: Any kind of malpractice will be severely dealt with.",
            },
            {
                "id": "hs-r-4",
                "text": "Wearing proper uniform. Every student should wear proper uniform which should be cleaned and ironed. Shoes should be polished and hair and nails kept clean and neat. Jewellery, especially gold, must not be worn to school. Hair colouring is not allowed.",
            },
            {
                "id": "hs-r-5",
                "text": "Students are strictly forbidden to bring cell phones or any electronic equipment to school.",
            },
        ],
    },
}


def validate_school_information_payload(payload: dict[str, Any]) -> None:
    """Validate structured School Information payload before storing in ContentRecord.

    Raises ValueError with a descriptive message if any field is invalid.
    """
    if not isinstance(payload, dict):
        raise ValueError("School information payload must be an object")

    timings = payload.get("timings")
    if not isinstance(timings, list):
        raise ValueError("timings must be a list")
    for idx, entry in enumerate(timings):
        if not isinstance(entry, dict):
            raise ValueError(f"Timing entry {idx + 1} must be an object")
        class_label = entry.get("classLabel")
        timing_val = entry.get("timings")
        if not isinstance(class_label, str) or not class_label.strip():
            raise ValueError(f"Timing entry {idx + 1} requires a class label")
        if not isinstance(timing_val, str) or not timing_val.strip():
            raise ValueError(f"Timing entry {idx + 1} requires timings")

    timings_note = payload.get("timingsNote", "")
    if not isinstance(timings_note, str):
        raise ValueError("timingsNote must be a string")

    uniforms = payload.get("uniforms")
    if not isinstance(uniforms, list):
        raise ValueError("uniforms must be a list")
    for idx, entry in enumerate(uniforms):
        if not isinstance(entry, dict):
            raise ValueError(f"Uniform entry {idx + 1} must be an object")
        class_label = entry.get("classLabel")
        day = entry.get("day")
        boys = entry.get("boys")
        girls = entry.get("girls")
        if not isinstance(class_label, str) or not class_label.strip():
            raise ValueError(f"Uniform entry {idx + 1} requires a class")
        if not isinstance(day, str) or not day.strip():
            raise ValueError(f"Uniform entry {idx + 1} requires a day")
        for field_name, items in (("boys", boys), ("girls", girls)):
            if not isinstance(items, list) or not items:
                raise ValueError(
                    f"Uniform entry {idx + 1} requires at least one {field_name} item"
                )
            for item in items:
                if not isinstance(item, str) or not item.strip():
                    raise ValueError(
                        f"Uniform entry {idx + 1} {field_name} items must be non-empty text"
                    )

    rules = payload.get("rules")
    if not isinstance(rules, list):
        raise ValueError("rules must be a list")
    for idx, entry in enumerate(rules):
        if not isinstance(entry, dict):
            raise ValueError(f"Rule {idx + 1} must be an object")
        text = entry.get("text")
        if not isinstance(text, str) or not text.strip():
            raise ValueError(f"Rule {idx + 1} requires non-empty text")


async def seed_school_information_in_session(session: AsyncSession) -> None:
    """Populate initial verified School Information records only if absent."""
    keys = list(INITIAL_SCHOOL_INFORMATION.keys())
    existing_keys = set(
        (
            await session.scalars(
                select(ContentRecord.record_key).where(ContentRecord.record_key.in_(keys))
            )
        ).all()
    )
    added = False
    for record_key, payload in INITIAL_SCHOOL_INFORMATION.items():
        if record_key in existing_keys:
            continue
        session.add(
            ContentRecord(
                record_key=record_key,
                payload=json.dumps(payload, ensure_ascii=False),
            )
        )
        added = True

    if added:
        await session.commit()
        logger.info("Seeded missing initial School Information records")


async def seed_school_information() -> None:
    """Safely seed initial School Information records on startup if missing."""
    async with SessionFactory() as session:
        try:
            await seed_school_information_in_session(session)
        except IntegrityError:
            await session.rollback()
            logger.warning(
                "School Information seed hit integrity error (likely created concurrently)"
            )
        except Exception as exc:
            await session.rollback()
            logger.error("School Information seed failed: %s", exc)
            raise
