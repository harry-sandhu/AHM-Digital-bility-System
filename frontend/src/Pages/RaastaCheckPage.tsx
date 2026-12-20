import React, { useState } from "react";
import { Link } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Polyline, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import BrandMark from "../components/BrandMark";

type RiskLevel = "Low" | "Moderate" | "High" | "Severe";

type SampleRoute = {
  id: string;
  recommended: boolean;
  distanceKm: number;
  durationMinutes: number;
  weatherRisk: RiskLevel;
  weatherNote: string;
  trafficNote: string;
  fuelStops: number;
  dhabas: number;
  path: Array<[number, number]>;
  checkpoints: Array<{ position: [number, number]; label: string; risk: RiskLevel }>;
};

const RISK_STYLES: Record<RiskLevel, string> = {
  Low: "bg-success-50 text-success-700 border-success-100",
  Moderate: "bg-amber-50 text-amber-700 border-amber-100",
  High: "bg-accent-50 text-accent-700 border-accent-100",
  Severe: "bg-danger-50 text-danger-700 border-danger-100",
};

// Illustrative Delhi -> Jaipur corridor. Not real routing/weather/traffic
// data - replace once HERE/OpenRouteService/Open-Meteo are wired up.
const SAMPLE_ROUTES: SampleRoute[] = [
  {
    id: "route-1",
    recommended: true,
    distanceKm: 281,
    durationMinutes: 320,
    weatherRisk: "Low",
    weatherNote: "Clear skies expected along NH48",
    trafficNote: "Light near Gurugram, clears after Manesar",
    fuelStops: 6,
    dhabas: 9,
    path: [
      [28.6139, 77.209],
      [28.4089, 77.0378],
      [27.8974, 76.6103],
      [27.1767, 76.0827],
      [26.9124, 75.7873],
    ],
    checkpoints: [
      { position: [28.4089, 77.0378], label: "Gurugram - clear", risk: "Low" },
      { position: [27.1767, 76.0827], label: "Behror - clear", risk: "Low" },
    ],
  },
  {
    id: "route-2",
    recommended: false,
    distanceKm: 309,
    durationMinutes: 365,
    weatherRisk: "Moderate",
    weatherNote: "Light fog likely near Alwar, early morning",
    trafficNote: "Heavy near toll plaza, evening hours",
    fuelStops: 5,
    dhabas: 7,
    path: [
      [28.6139, 77.209],
      [28.2, 76.7],
      [27.566, 76.625],
      [26.9124, 75.7873],
    ],
    checkpoints: [
      { position: [27.566, 76.625], label: "Alwar - fog risk, early morning", risk: "Moderate" },
    ],
  },
];

const RaastaCheckPage: React.FC = () => {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departure, setDeparture] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedRouteId, setSelectedRouteId] = useState(SAMPLE_ROUTES[0].id);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setHasSearched(true);
    setSelectedRouteId(SAMPLE_ROUTES[0].id);
  };

  const selectedRoute = SAMPLE_ROUTES.find((route) => route.id === selectedRouteId) || SAMPLE_ROUTES[0];

  return (
    <div className="page-shell">
      <header className="no-print sticky top-0 z-40 border-b border-brand-100 bg-paper-50/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <Link to="/">
            <BrandMark compact dark />
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/"
              className="rounded-full border border-brand-100 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-brand-200 hover:bg-brand-50"
            >
              Home
            </Link>
            <Link
              to="/login"
              className="rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700"
            >
              Log In
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-10">
        <p className="inline-flex rounded-pill bg-accent-50 px-3 py-1 text-xs font-semibold text-accent-700">
          Free for every Indian driver
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">Raasta Check</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-600">
          Check weather risk, traffic, and fuel/dhaba stops along your route before you leave - no account
          needed.
        </p>

        <form onSubmit={handleSubmit} className="card mt-8 grid gap-4 p-6 md:grid-cols-[1fr_1fr_auto_auto]">
          <input
            type="text"
            placeholder="From (e.g. Delhi)"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            className="input"
            required
          />
          <input
            type="text"
            placeholder="To (e.g. Jaipur, RJ)"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className="input"
            required
          />
          <input
            type="datetime-local"
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
            className="input"
          />
          <button
            type="submit"
            className="rounded-2xl bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700"
          >
            Check Route
          </button>
        </form>

        {hasSearched && (
          <>
            <div className="mt-4 rounded-card border border-accent-100 bg-accent-50 px-4 py-3 text-xs leading-5 text-accent-700">
              Sample preview - showing illustrative data while live weather, traffic, and fuel-stop data is
              being wired up. This is not yet based on your actual route.
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {SAMPLE_ROUTES.map((route) => (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`card p-5 text-left transition ${
                    selectedRouteId === route.id ? "ring-2 ring-brand-400" : "hover:border-brand-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {route.distanceKm} km &middot; {Math.round(route.durationMinutes / 60)}h{" "}
                      {route.durationMinutes % 60}m
                    </p>
                    {route.recommended && (
                      <span className="rounded-pill bg-success-50 px-2 py-1 text-xs font-semibold text-success-700">
                        Recommended
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <span
                      className={`rounded-pill border px-2 py-1 text-xs font-semibold ${RISK_STYLES[route.weatherRisk]}`}
                    >
                      Weather: {route.weatherRisk}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-500">{route.weatherNote}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">Traffic: {route.trafficNote}</p>
                  <p className="mt-2 text-xs font-medium text-slate-600">
                    {route.fuelStops} fuel stops &middot; {route.dhabas} dhabas on this route
                  </p>
                </button>
              ))}
            </div>

            <div className="card mt-6 overflow-hidden">
              <MapContainer
                center={selectedRoute.path[Math.floor(selectedRoute.path.length / 2)]}
                zoom={7}
                scrollWheelZoom={false}
                style={{ height: "380px", width: "100%" }}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <Polyline positions={selectedRoute.path} pathOptions={{ color: "#204768", weight: 4 }} />
                {selectedRoute.checkpoints.map((checkpoint) => (
                  <Marker key={checkpoint.label} position={checkpoint.position}>
                    <Popup>{checkpoint.label}</Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>
          </>
        )}

        <p className="mt-8 text-xs leading-5 text-slate-400">
          Raasta Check is advisory, not a guarantee - conditions can change quickly. Always use your own
          judgement and follow local authorities' guidance.
        </p>
      </div>
    </div>
  );
};

export default RaastaCheckPage;
