import { redirect } from "next/navigation";

type BookingSearchParams = {
  [key: string]: string | string[] | undefined;
};

export default async function ConfirmBookingPage({
  searchParams,
}: {
  searchParams: Promise<BookingSearchParams>;
}) {
  const { serviceId, slotId } = await searchParams;
  if (typeof serviceId !== "string") {
    redirect("/#services");
  }

  const query = new URLSearchParams({ serviceId });
  if (typeof slotId === "string") {
    query.set("slotId", slotId);
  }
  redirect(`/?${query.toString()}`);
}
