import Image from "next/image";

/** Kampüs360 wordmark: "Kampüs" text followed by the arrow-shaped 360 mark (public/brand/kampus360-360.svg). */
export function BrandWordmark() {
  return (
    <>
      Kampüs
      <Image
        src="/brand/kampus360-360.svg"
        alt=""
        aria-hidden="true"
        width={250}
        height={113}
        unoptimized
        priority
        className="campus-wordmark__mark"
      />
    </>
  );
}
