"use server";

import { redirect } from "next/navigation";
import { submitCongratulations } from "@/app/groom/actions";

export async function sendCongratulations(infoToken: string, formData: FormData) {
  await submitCongratulations(infoToken, formData);
  redirect(`/g/${encodeURIComponent(infoToken)}?sent=1`);
}
