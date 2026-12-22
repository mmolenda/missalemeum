import React from "react";
import WidgetPropers from "@/components/WidgetPropers";
import {notFound} from "next/navigation";
import {calendarWindow, supportedProper} from "@/components/calendarWindow";
import {callApi, generateLocalisedMetadata} from "@/components/utils";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id?: string[] }> }){
  const { locale } = await params
  return generateLocalisedMetadata(locale, {noIndex: true});
}

export default async function Page({params}: { params: Promise<{locale: string, id?: string[]}> }) {
  const { id, locale } = await params
  const bounds = calendarWindow()
  const idOrToday = id?.[0] ?? bounds.today
  if ((id && id.length !== 1) || !supportedProper(idOrToday, bounds)) notFound()
  const response = await callApi(locale, "proper", idOrToday)
  if (!response.ok) notFound()
  return (<WidgetPropers lang={locale} id={idOrToday} contents={await response.json()} version={process.env.NEXT_PUBLIC_BUILD_VERSION} />)
}
