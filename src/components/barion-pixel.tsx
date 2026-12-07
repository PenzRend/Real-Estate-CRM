import Script from "next/script";

// Base Barion Pixel: Barion's fraud-prevention code, required on every page of
// a shop that takes card payments through Barion. Described on /adatvedelem.
// Off until NEXT_PUBLIC_BARION_PIXEL_ID (BP-0000000000-00) is set.

const PIXEL_ID = (process.env.NEXT_PUBLIC_BARION_PIXEL_ID ?? "").trim();
// Letters, digits and dashes only: it goes into an inline script.
const valid = /^BP-[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(PIXEL_ID) && PIXEL_ID.length <= 40;

export function BarionPixel() {
  if (!valid) return null;
  return (
    <>
      <Script id="barion-pixel" strategy="afterInteractive">
        {`window.bp=window.bp||function(){(window.bp.q=window.bp.q||[]).push(arguments)};window.bp.l=1*new Date();
var s=document.createElement("script");s.async=true;s.src="https://pixel.barion.com/bp.js";document.head.appendChild(s);
window.barion_pixel_id="${PIXEL_ID}";bp("init","addBarionPixelId",window.barion_pixel_id);`}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img height="1" width="1" style={{ display: "none" }} alt="" src={`https://pixel.barion.com/a.gif?ba_pixel_id=${PIXEL_ID}&ev=contentView&noscript=1`} />
      </noscript>
    </>
  );
}
