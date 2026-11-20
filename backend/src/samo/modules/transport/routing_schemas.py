from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from samo.modules.transport.schemas import (
    DirectionsMode,
    Latitude,
    LineString,
    Longitude,
    Nonnegative,
)


class GeoPoint(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    lat: Latitude
    lon: Longitude


class RoutingMetadata(BaseModel):
    provider: Literal["osrm"] = "osrm"
    profile: DirectionsMode
    graph_version: str | None = None
    profile_name: str
    status: Literal["estimated"] = "estimated"
    attribution: str = "OSRM; © OpenStreetMap contributors"


class TravelTimeMatrix(BaseModel):
    locations: list[GeoPoint]
    durations: list[list[Nonnegative | None]]
    distances: list[list[Nonnegative | None]] | None = None
    metadata: RoutingMetadata

    @model_validator(mode="after")
    def validate_shape(self):
        size = len(self.locations)
        for matrix in (self.durations, self.distances):
            if matrix is not None and (
                len(matrix) != size or any(len(row) != size for row in matrix)
            ):
                raise ValueError("Matrix shape must match input locations")
        return self


class OptimizedRoute(BaseModel):
    input_indices: list[int]
    duration_seconds: Nonnegative
    distance_meters: Nonnegative
    geometry: LineString
    metadata: RoutingMetadata
    warnings: list[str] = Field(default_factory=lambda: ["ordering_requires_schedule_validation"])


class SnappedPoint(BaseModel):
    location: GeoPoint
    distance_meters: Nonnegative
    metadata: RoutingMetadata
