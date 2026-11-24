"use client";

// Точка входа маршрута "/" — вся логика разнесена по hooks/, components/ и lib/client/.
import { OrderTrackProvider } from "../hooks/useOrderTrack";
import OrderTrackApp from "../components/OrderTrackApp";

export default function Home() {
  return (
    <OrderTrackProvider>
      <OrderTrackApp />
    </OrderTrackProvider>
  );
}
