import type { ReactNode } from "react";
import "./globals.css";
export const metadata = { title: "OrderTrack — учёт заказов", description: "Информационная система учёта заказов клиентов" };
export default function Layout({children}:{children:ReactNode}) {return <html lang="ru"><body>{children}</body></html>}
