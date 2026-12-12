from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
    model_validator,
)

Code = Annotated[
    str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=1, max_length=40)
]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Category = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Inventory = Annotated[int, Field(strict=True, ge=0, le=1_000_000_000)]
Price = Annotated[int, Field(strict=True, ge=0, le=1_000_000_000)]
Quantity = Annotated[int, Field(strict=True, gt=0, le=1_000_000_000)]
ImageUrl = Annotated[str, Field(max_length=2048)]
Description = Annotated[str, Field(max_length=5000)]
Instant = Annotated[AwareDatetime, AfterValidator(lambda instant: instant.astimezone(UTC))]


def as_utc(value: datetime) -> datetime:
    # SQLite reads timestamps without the timezone marker. All input is normalized to UTC.
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


UtcOutput = Annotated[
    datetime, PlainSerializer(lambda value: as_utc(value).isoformat(), return_type=str)
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EventCreate(Input):
    code: Code
    name: Label
    venue: Label
    category: Category
    starts_at: Instant
    price_paise: Price
    seats_available: Inventory
    image_url: ImageUrl = ""
    description: Description = ""


class EventPatch(Input):
    code: Code | None = None
    name: Label | None = None
    venue: Label | None = None
    category: Category | None = None
    starts_at: Instant | None = None
    price_paise: Price | None = None
    seats_available: Inventory | None = None
    image_url: ImageUrl | None = None
    description: Description | None = None

    @model_validator(mode="after")
    def require_changes(self):
        if not self.model_fields_set or any(getattr(self, k) is None for k in self.model_fields_set):
            raise ValueError("Supply at least one event field. Values cannot be null.")
        return self


class EventView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    code: str
    name: str
    venue: str
    category: str
    starts_at: UtcOutput
    price_paise: int
    seats_available: int
    # Seats currently set aside by unexpired holds and offers. Bookable now = available - held.
    seats_held: int = 0
    image_url: str
    description: str


class AddSeats(Input):
    seats: Quantity


class Reserve(Input):
    tickets: Quantity


class WaitlistJoin(Input):
    tickets: Quantity = 1


class BookingView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    event: EventView
    tickets: int
    unit_price_paise: int
    total_price_paise: int
    booked_at: UtcOutput
    status: Literal["confirmed", "cancelled"]


class HoldView(BaseModel):
    event: EventView
    tickets: int
    total_price_paise: int
    kind: Literal["checkout", "offer"]
    expires_at: UtcOutput
