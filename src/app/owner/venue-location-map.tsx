"use client";

import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";

type Coordinates = { lat: number; lng: number };

type VenueLocationMapProps = {
  latitude?: number | null;
  longitude?: number | null;
};

const defaultCenter: Coordinates = { lat: 24.7136, lng: 46.6753 };

function MapPickerEvents({ onSelect }: { onSelect: (coordinates: Coordinates) => void }) {
  useMapEvents({
    click(event) {
      onSelect({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function MapCenter({ coordinates }: { coordinates: Coordinates | null }) {
  const map = useMap();

  useEffect(() => {
    if (coordinates) map.setView(coordinates, Math.max(map.getZoom(), 14));
  }, [coordinates, map]);

  return null;
}

export function VenueLocationMap({ latitude, longitude }: VenueLocationMapProps) {
  const initialCoordinates = latitude != null && longitude != null ? { lat: latitude, lng: longitude } : null;
  const [coordinates, setCoordinates] = useState<Coordinates | null>(initialCoordinates);
  const [latitudeValue, setLatitudeValue] = useState(latitude == null ? "" : String(latitude));
  const [longitudeValue, setLongitudeValue] = useState(longitude == null ? "" : String(longitude));
  const [locationError, setLocationError] = useState("");

  function selectLocation(next: Coordinates) {
    setCoordinates(next);
    setLatitudeValue(next.lat.toFixed(6));
    setLongitudeValue(next.lng.toFixed(6));
    setLocationError("");
  }

  function updateCoordinate(axis: keyof Coordinates, value: string) {
    const nextLatitude = axis === "lat" ? value : latitudeValue;
    const nextLongitude = axis === "lng" ? value : longitudeValue;
    if (axis === "lat") setLatitudeValue(value);
    else setLongitudeValue(value);

    const lat = Number(nextLatitude);
    const lng = Number(nextLongitude);
    if (nextLatitude !== "" && nextLongitude !== "" && Number.isFinite(lat) && Number.isFinite(lng)) {
      setCoordinates({ lat, lng });
    } else {
      setCoordinates(null);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationError("ميزة تحديد الموقع غير متاحة في هذا المتصفح.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => selectLocation({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      }),
      () => setLocationError("تعذر تحديد موقعك. اسمح بالوصول للموقع أو اختره على الخريطة."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">اختر موقع الصالة بالنقر على الخريطة</p>
        <button type="button" onClick={useCurrentLocation} className="rounded-lg border px-3 py-2 text-sm">
          استخدام موقعي الحالي
        </button>
      </div>
      <div className="h-72 overflow-hidden rounded-xl border border-stone-200">
        <MapContainer
          center={coordinates ?? defaultCenter}
          zoom={coordinates ? 14 : 11}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapPickerEvents onSelect={selectLocation} />
          <MapCenter coordinates={coordinates} />
          {coordinates ? <CircleMarker center={coordinates} radius={9} pathOptions={{ color: "#b45309", fillOpacity: 0.9 }} /> : null}
        </MapContainer>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          خط العرض
          <input
            name="location_lat"
            type="number"
            step="any"
            min={-90}
            max={90}
            value={latitudeValue}
            onChange={(event) => updateCoordinate("lat", event.target.value)}
            className="mt-1 w-full rounded-lg border p-2"
          />
        </label>
        <label className="text-sm">
          خط الطول
          <input
            name="location_lng"
            type="number"
            step="any"
            min={-180}
            max={180}
            value={longitudeValue}
            onChange={(event) => updateCoordinate("lng", event.target.value)}
            className="mt-1 w-full rounded-lg border p-2"
          />
        </label>
      </div>
      {locationError ? <p role="alert" className="text-sm text-red-700">{locationError}</p> : null}
    </div>
  );
}
