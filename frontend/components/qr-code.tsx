"use client";

import { useQuery } from "@tanstack/react-query";
import QRCode from "qrcode";

export function QrCode({ value }: { value: string }) {
  const { data } = useQuery({
    queryKey: ["qr", value],
    queryFn: () => QRCode.toString(value, { type: "svg", margin: 0 }),
    staleTime: Infinity,
  });
  return (
    <div
      role="img"
      aria-label="QR code for the checkout link"
      className="size-40 rounded-md border border-line bg-white p-3"
      // The SVG is generated locally by the qrcode library.
      dangerouslySetInnerHTML={{ __html: data ?? "" }}
    />
  );
}
