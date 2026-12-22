"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import Modal from "../ui/Modal";
import DocumentModal from "./DocumentModal";
import PaymentModal from "./PaymentModal";
import ShipmentModal from "./ShipmentModal";

export default function ModalHost() {
  const { role, current, modal, setModal } = useOrderTrack();
  if (!role || !current || !modal) return null;
  return (
    <Modal
      title={
        modal === "payment"
          ? `F07 · Оплата OT-${current.id}`
          : modal === "shipment"
            ? `F08 · Отгрузка OT-${current.id}`
            : `F11 · Счёт на оплату OT-${current.id}`
      }
      onClose={() => setModal(null)}
    >
      {modal === "payment" && <PaymentModal />}
      {modal === "shipment" && <ShipmentModal />}
      {modal === "document" && <DocumentModal />}
    </Modal>
  );
}
