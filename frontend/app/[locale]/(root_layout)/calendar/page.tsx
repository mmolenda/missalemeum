import React from "react";
import ListProper from "@/components/ListProper";
import { calendarWindow, initialRange } from "@/components/calendarWindow";
import { notFound } from "next/navigation";
import { callApi, generateLocalisedMetadata } from "@/components/utils";
import { CALENDAR_PAGE_DESCRIPTION, CALENDAR_PAGE_TITLE, Locale } from "@/components/intl";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const lang = (locale === "pl" ? "pl" : "en") as Locale;
  return generateLocalisedMetadata(locale, {
    titleFragment: CALENDAR_PAGE_TITLE[lang],
    description: CALENDAR_PAGE_DESCRIPTION[lang],
    pathSuffix: "/calendar",
  });
}


export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{ fromDate?: string }>;
}) {
  const { locale } = await params;
  const { fromDate } = (await searchParams) ?? {};
  const bounds = calendarWindow();
  const anchorDate = fromDate ?? bounds.today;
  const range = initialRange(anchorDate, bounds);
  if (!range) notFound();
  const query = new URLSearchParams(range).toString();
  const response = await callApi(locale, `calendar/range?${query}`);
  if (response.status !== 200) {
    notFound();
  }
  const items = await response.json();
  return (
    <ListProper
      lang={locale}
      anchorDate={anchorDate}
      items={items}
    />
  );
}
