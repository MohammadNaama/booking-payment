import { Suspense } from "react";
import { redirect } from "next/navigation";

type BookingSearchParams = {
  [key: string]: string | string[] | undefined;
};

async function ConfirmBookingPageContent({
  searchParams,
}: {
  searchParams: Promise<BookingSearchParams>;
}) {
  const { serviceId, slotId } = await searchParams;
  if (typeof serviceId !== "string") {
    redirect("/#services");
    return null;
  }

  const query = new URLSearchParams({ serviceId });
  if (typeof slotId === "string") {
    query.set("slotId", slotId);
  }
  redirect(`/?${query.toString()}`);
  return null;
}

export default function ConfirmBookingPage({
  searchParams,
}: {
  searchParams: Promise<BookingSearchParams>;
}) {
  return (
    <Suspense fallback={null}>
      <ConfirmBookingPageContent searchParams={searchParams} />
    </Suspense>
  );
}
