"use client";

import dynamic from "next/dynamic";

type VenueLocationPickerProps = {
  latitude?: number | null;
  longitude?: number | null;
};

const VenueLocationMap = dynamic(
  () => import("./venue-location-map").then((module) => module.VenueLocationMap),
  { ssr: false, loading: () => <div className="h-72 animate-pulse rounded-xl bg-stone-100" /> },
);

export function VenueLocationPicker(props: VenueLocationPickerProps) {
  return <VenueLocationMap {...props} />;
}
