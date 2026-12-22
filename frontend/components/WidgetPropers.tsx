"use client"

import React from "react";
import {Box, Button, IconButton, Typography} from "@mui/material";
import {calendarWindow, supportedDate, shiftDay} from "@/components/calendarWindow";
import {appbarDarkGrey, yellowish} from "@/components/designTokens";
import Logo from "./Logo";
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import {Locale, POWERED_BY, TODAY} from "./intl";
import {ContainerMedium} from "./styledComponents/ContainerMedium";
import Link from "next/link";
import {Link as MUILink} from "@mui/material";
import BilingualContent from "@/components/BilingualContent";
import {Content} from "@/components/types";
import {useSearchParams} from "next/navigation";

export default function WidgetPropers({lang, id, contents, version}: {
  lang: string,
  id: string,
  contents: Content[],
  version: string | undefined
}) {
  const searchParams = useSearchParams()
  const themeUrlParam = searchParams.get("theme") ? `?theme=${searchParams.get("theme")}` : ""
  const bounds = calendarWindow()
  const isDay = supportedDate(id, bounds)
  const previous = isDay && id > bounds.first ? shiftDay(id, -1) : null
  const next = isDay && id < bounds.last ? shiftDay(id, 1) : null
  const widgetUrl = (day: string) => `/${lang}/widgets/propers/${day}${themeUrlParam}`

  return (
    <><ContainerMedium sx={{mt: "0.5rem", textAlign: "right"}}>
      {previous && <IconButton component={Link} aria-label="back" size="small" prefetch={false}
                               href={widgetUrl(previous)}><ArrowBackIcon/></IconButton>}
      <Button component={Link} aria-label="today" size="small" variant="outlined" prefetch={false}
              href={widgetUrl(bounds.today)}>{TODAY[lang as Locale]}</Button>
      {next && <IconButton component={Link} aria-label="forward" size="small" prefetch={false}
                           href={widgetUrl(next)}><ArrowForwardIcon/></IconButton>}
    </ContainerMedium>
      <BilingualContent
        lang={lang}
        id={id}
        contents={contents}
        widgetMode={true}
        apiEndpoint="proper"
      />
      {version && <ContainerMedium sx={{display: "flex", justifyContent: "space-between"}}>
        <Typography
          sx={{
            py: "2rem",
            color: (theme) => theme.palette.mode === "dark" ? "primary.dark" : "primary.light",
            fontSize: "0.75rem"
          }}>{version}</Typography>
      </ContainerMedium>}
      <Box sx={{
        position: "fixed",
        bottom: 0,
        width: "100%",
        paddingY: "0.05rem",
        textAlign: "center",
        backgroundColor: appbarDarkGrey,
        color: yellowish
      }}>{POWERED_BY[lang as Locale]}{' '}
        <MUILink target="_blank" href="https://www.missalemeum.com" sx={{color: yellowish}}>
          <Logo width={10} height={10}/>Missale Meum
        </MUILink></Box></>
  )
}
