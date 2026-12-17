"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { MapPin, Navigation, Search, X, Check } from "lucide-react";
import { toast } from "sonner";
import "leaflet/dist/leaflet.css";

export interface PickedLocation {
  latitude: number;
  longitude: number;
  address: string;
  postal_code?: string;
  area_label?: string;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    postcode?: string;
    suburb?: string;
    village?: string;
    city_district?: string;
    town?: string;
    city?: string;
    county?: string;
    state?: string;
  };
}

interface LocationPinPickerProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  initialLat?: number | null;
  initialLng?: number | null;
  initialAddress?: string;
  onClose: () => void;
  onConfirm: (loc: PickedLocation) => void;
}

const DEFAULT_LAT = -6.2088; // Jakarta
const DEFAULT_LNG = 106.8456;

export function LocationPinPicker({
  open,
  title = "Pilih Titik Lokasi",
  subtitle = "Geser pin atau tap peta biar driver nggak salah alamat",
  initialLat,
  initialLng,
  initialAddress = "",
  onClose,
  onConfirm,
}: LocationPinPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerRef = useRef<any>(null);

  const [lat, setLat] = useState<number>(initialLat ?? DEFAULT_LAT);
  const [lng, setLng] = useState<number>(initialLng ?? DEFAULT_LNG);
  const [address, setAddress] = useState<string>(initialAddress);
  const [postalCode, setPostalCode] = useState<string>("");
  const [areaLabel, setAreaLabel] = useState<string>("");
  const [resolving, setResolving] = useState<boolean>(false);
  const [locatingGps, setLocatingGps] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searching, setSearching] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([]);

  const reverseGeocode = useCallback(async (targetLat: number, targetLng: number) => {
    try {
      setResolving(true);
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
        targetLat
      )}&lon=${encodeURIComponent(targetLng)}&addressdetails=1&accept-language=id`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      if (data?.display_name) {
        setAddress(data.display_name);
      }
      const addr = data?.address || {};
      const pc = addr.postcode ? String(addr.postcode).replace(/\D/g, "") : "";
      setPostalCode(pc);
      const areaParts = [
        addr.village || addr.suburb,
        addr.city_district || addr.town,
        addr.city || addr.county,
      ].filter(Boolean);
      setAreaLabel(areaParts.join(", "));
    } catch {
      // keep manual coordinates & address
    } finally {
      setResolving(false);
    }
  }, []);

  const movePinTo = useCallback(
    (newLat: number, newLng: number, shouldReverse = true) => {
      const roundedLat = Number(newLat.toFixed(6));
      const roundedLng = Number(newLng.toFixed(6));
      setLat(roundedLat);
      setLng(roundedLng);
      if (markerRef.current) {
        markerRef.current.setLatLng([roundedLat, roundedLng]);
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.setView([roundedLat, roundedLng], Math.max(mapInstanceRef.current.getZoom(), 16), {
          animate: true,
        });
      }
      if (shouldReverse) {
        reverseGeocode(roundedLat, roundedLng);
      }
    },
    [reverseGeocode]
  );

  useEffect(() => {
    if (!open) return;
    const startLat = initialLat ?? DEFAULT_LAT;
    const startLng = initialLng ?? DEFAULT_LNG;
    setLat(startLat);
    setLng(startLng);
    if (initialAddress) setAddress(initialAddress);

    let disposed = false;
    let map: any = null;

    (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !mapContainerRef.current) return;

      // Clear any leftover Leaflet container state
      if ((mapContainerRef.current as any)._leaflet_id) {
        (mapContainerRef.current as any)._leaflet_id = null;
      }

      map = L.map(mapContainerRef.current, {
        center: [startLat, startLng],
        zoom: initialLat ? 16 : 13,
        zoomControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19,
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: "mitra-map-pin",
        html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;transform:translate(-18px,-34px);">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="#dc2626" stroke="#ffffff" stroke-width="1.8">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
            <circle cx="12" cy="10" r="3" fill="#ffffff"></circle>
          </svg>
        </div>`,
        iconSize: [0, 0],
      });

      const marker = L.marker([startLat, startLng], {
        draggable: true,
        icon: pinIcon,
      }).addTo(map);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        setLat(Number(pos.lat.toFixed(6)));
        setLng(Number(pos.lng.toFixed(6)));
        reverseGeocode(pos.lat, pos.lng);
      });

      map.on("click", (ev: any) => {
        const pos = ev.latlng;
        marker.setLatLng(pos);
        setLat(Number(pos.lat.toFixed(6)));
        setLng(Number(pos.lng.toFixed(6)));
        reverseGeocode(pos.lat, pos.lng);
      });

      mapInstanceRef.current = map;
      markerRef.current = marker;

      setTimeout(() => {
        if (!disposed && map) map.invalidateSize();
      }, 200);

      if (!initialAddress) {
        reverseGeocode(startLat, startLng);
      }
    })();

    return () => {
      disposed = true;
      if (map) {
        map.remove();
      }
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, [open, initialLat, initialLng, initialAddress, reverseGeocode]);

  const handleSearchPlace = async () => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      toast.info("Ketik minimal 3 huruf nama jalan, gedung, atau area ya.");
      return;
    }
    try {
      setSearching(true);
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=id&addressdetails=1&limit=5&accept-language=id&q=${encodeURIComponent(
        q
      )}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Gagal mencari alamat");
      const list: NominatimResult[] = await res.json();
      setSearchResults(Array.isArray(list) ? list : []);
      if (!list || list.length === 0) {
        toast.info("Lokasinya nggak ketemu. Coba nama jalan atau kecamatan lain ya.");
      }
    } catch {
      toast.error("Belum bisa cari lokasi di peta.");
    } finally {
      setSearching(false);
    }
  };

  const handleUseMyGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Browser kamu belum mendukung GPS.");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        movePinTo(pos.coords.latitude, pos.coords.longitude, true);
        toast.success("Lokasi GPS ketemu.");
      },
      () => {
        setLocatingGps(false);
        toast.error("Akses GPS belum aktif. Kamu bisa geser pin manual di peta.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 bg-white">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-red-600 shrink-0" />
              <span>{title}</span>
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peta"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & GPS Controls */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Cari jalan, perumahan, kampus, gedung..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSearchPlace();
                  }
                }}
                className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder-slate-500 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={searching}
              onClick={handleSearchPlace}
              className="h-9 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 shrink-0"
            >
              {searching ? "..." : "Cari"}
            </button>
            <button
              type="button"
              disabled={locatingGps}
              onClick={handleUseMyGps}
              title="Pakai lokasi GPS sekarang"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 flex items-center gap-1 shrink-0 transition-colors"
            >
              <Navigation className="h-3.5 w-3.5 text-red-600" />
              <span className="hidden sm:inline">{locatingGps ? "Mencari..." : "GPS"}</span>
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 shadow-xs">
              {searchResults.map((item) => (
                <button
                  key={item.place_id}
                  type="button"
                  onClick={() => {
                    const pLat = parseFloat(item.lat);
                    const pLng = parseFloat(item.lon);
                    setAddress(item.display_name);
                    setPostalCode(
                      item.address?.postcode
                        ? String(item.address.postcode).replace(/\D/g, "")
                        : ""
                    );
                    const areaParts = [
                      item.address?.village || item.address?.suburb,
                      item.address?.city_district || item.address?.town,
                      item.address?.city || item.address?.county,
                    ].filter(Boolean);
                    setAreaLabel(areaParts.join(", "));
                    setSearchResults([]);
                    movePinTo(pLat, pLng, false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-800 hover:bg-slate-100 leading-snug"
                >
                  {item.display_name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Interactive Leaflet Map Canvas */}
        <div className="relative h-72 sm:h-80 w-full bg-slate-100">
          <div ref={mapContainerRef} className="h-full w-full z-0" />
          <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded-md bg-white/95 border border-slate-200 px-2.5 py-1 text-[10px] font-semibold text-slate-700 shadow-xs">
            Tap peta atau geser pin merah biar makin akurat
          </div>
        </div>

        {/* Selected Address Summary & Confirm */}
        <div className="p-4 bg-white border-t border-slate-200 space-y-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-800">
                {resolving ? "Lagi cari alamat..." : "Titik Lokasi Dipilih"}
              </span>
              <span className="font-mono tabular-nums text-[10px] text-slate-600">
                {lat.toFixed(5)}, {lng.toFixed(5)}
              </span>
            </div>
            <p className="text-xs text-slate-900 leading-snug line-clamp-2">
              {address || "Geser pin di peta buat pilih alamat"}
            </p>
            {(areaLabel || postalCode) && (
              <p className="text-[11px] font-medium text-slate-600">
                {[areaLabel, postalCode ? `Kode Pos ${postalCode}` : ""].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm({
                  latitude: lat,
                  longitude: lng,
                  address: address || `Koordinat ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
                  postal_code: postalCode || undefined,
                  area_label: areaLabel || undefined,
                });
                onClose();
              }}
              className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors inline-flex items-center gap-1.5"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Pakai Titik Ini</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
