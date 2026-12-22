"use client"

import "react-datepicker/dist/react-datepicker.css";
import slugify from "slugify";
import {
  Box,
  Typography,
  ToggleButtonGroup,
  ToggleButton,
  useMediaQuery,
  IconButton,
  Select,
  MenuItem,
  Snackbar
} from "@mui/material";
import ShareIcon from '@mui/icons-material/Share';
import {
  MENUITEM_SUPPLEMENT,
  MSG_ADDRESS_COPIED,
  COMMEMORATION,
  DISPLACED,
  Locale
} from "./intl";
import Md from "./styledComponents/Md";
import MyLink from "./MyLink";
import ArticleTags from "./ArticleTags";
import React, {
  Dispatch,
  Fragment,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import {Body, Content} from "@/components/types";
import { PdfDownloadMenu } from "@/components/pdfDownload";


const xVernacular = 'x-vernacular'
const xLatin = 'x-latin'

const getObservanceTitle = (observance: string | { title?: string }) =>
  typeof observance === "string" ? observance : (observance.title ?? "");

export type BilingualContentProps = {
  lang: string
  id: string
  contents: Content[]
  backButtonRef?: string
  singleColumnAsRubric?: boolean
  markdownNewlines?: boolean
  widgetMode?: boolean
  apiEndpoint?: string
}

export default function BilingualContent({
                                           lang,
                                           id,
                                           contents,
                                           backButtonRef = "",
                                           singleColumnAsRubric = false,
                                           markdownNewlines = false,
                                           widgetMode = false,
                                           apiEndpoint
                                         }: BilingualContentProps) {
  const [index, setIndex] = useState(0)
  const [hashIndex, setHashIndex] = useState<number | null>(null)

  useEffect(() => {
    if (typeof window === "undefined") {
      return
    }

    const updateFromHash = () => {
      const hashValue = window.location.hash.substring(1)
      const parsed = Number.parseInt(hashValue, 10)
      const hasValidIndex = !Number.isNaN(parsed) && parsed >= 0 && parsed < contents.length

      if (hasValidIndex) {
        setIndex(parsed)
        if (parsed <= 2) {
          setHashIndex(parsed)
        } else {
          setHashIndex(null)
        }
      } else {
        setIndex(0)
        setHashIndex(null)
      }
    }

    updateFromHash()
    window.addEventListener("hashchange", updateFromHash)

    return () => {
      window.removeEventListener("hashchange", updateFromHash)
    }
  }, [contents.length])

  const backButton = (backButtonRef && <IconButton
    aria-label={lang === "pl" ? "Wróć" : "Go back"}
    component={Link}
    prefetch={false}
    href={backButtonRef}
    sx={{backgroundColor: "background.default", opacity: 0.9}}
  >
    <ArrowBackIcon/>
  </IconButton>)

  return (
    <Article
      id={id}
      lang={lang}
      contents={contents}
      index={index}
      setIndex={setIndex}
      singleColumnAsRubric={singleColumnAsRubric}
      backButton={backButton}
      markdownNewlines={markdownNewlines}
      widgetMode={widgetMode}
      hashIndex={hashIndex}
      setHashIndex={setHashIndex}
      apiEndpoint={apiEndpoint}
    />
  )
}

const Article = ({
                   lang,
                   id,
                   contents,
                   index,
                   setIndex,
                   markdownNewlines,
                   backButton,
                   widgetMode,
                   singleColumnAsRubric,
                   hashIndex,
                   setHashIndex,
                   apiEndpoint
                 }: {
  lang: string
  id: string
  contents: Content[]
  index: number
  setIndex: Dispatch<SetStateAction<number>>
  setHashIndex: Dispatch<SetStateAction<number | null>>
  backButton: React.ReactNode
  markdownNewlines: boolean
  widgetMode: boolean
  singleColumnAsRubric: boolean
  hashIndex: number | null
  apiEndpoint?: string
}) => {
  const [bilingualLang, setBilingualLang] = useState(xVernacular)
  const [shareMessage, setShareMessage] = useState("");
  const content: Content = contents[index]
  const supplementRef = usePathname().split("/").slice(2).join("/");
  const itemRefs = useRef<Record<string, HTMLElement | null>>({})
  const pdfResourceId = useMemo(() => apiEndpoint ? id : null, [apiEndpoint, id])

  const registerItemRef = useCallback((slug: string | null) => (element: HTMLElement | null) => {
    if (!slug) {
      return
    }

    if (element) {
      itemRefs.current[slug] = element
    } else {
      delete itemRefs.current[slug]
    }
  }, [])

  const scrollToListItem = useCallback((itemId: string) => {
    if (!itemId) {
      window.scrollTo({top: 0})
      return
    }

    const itemElement = itemRefs.current[itemId]
    if (itemElement) {
      itemElement.scrollIntoView({block: "center", behavior: "auto"})
    } else {
      window.scrollTo({top: 0})
    }
  }, [])

  useEffect(() => {
    scrollToListItem(window.location.hash.substring(1))
  }, [scrollToListItem])

  const isBilingual = () => {
    for (const section of content.sections) {
      for (const bodyItem of section.body) {
        if (bodyItem.length > 1) {
          return true
        }
      }
    }
    return false
  }

  const share = async () => {
    const title = document.title
    const url = document.location.href
    try {
      if (navigator.share) {
        await navigator.share({title, url});
      } else {
        await navigator.clipboard.writeText(url);
        setShareMessage(MSG_ADDRESS_COPIED[lang as Locale]);
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        setShareMessage(lang === "pl" ? "Nie udało się udostępnić adresu. Spróbuj ponownie." : "Could not share the link. Please try again.");
      }
    }
  }
  return (
    <>
      <Box sx={{
        position: "fixed",
        top: (theme) => {
          // we just need the value of theme.components?.MuiAppBar?.styleOverrides?.root.height
          // all the code below is to appease typescript linter
          const root = theme.components?.MuiAppBar?.styleOverrides?.root;
          const height = root && typeof root === 'object' && 'height' in root ? root.height : "0px";
          return height as string;
        }
      }}
      >
        {backButton}
      </Box>
      {!widgetMode && <Box sx={{display: "flex", justifyContent: "flex-end"}}>
        <IconButton aria-label={lang === "pl" ? "Udostępnij" : "Share"} onClick={() => void share()}>
          <ShareIcon/>
        </IconButton>
        <Snackbar open={Boolean(shareMessage)} message={shareMessage} autoHideDuration={5000}
          onClose={() => setShareMessage("")} />
        <PdfDownloadMenu
          lang={lang}
          apiEndpoint={apiEndpoint}
          resourceId={pdfResourceId}
          indexParam={hashIndex}
        />
      </Box>}
      <Box sx={{px: "0.75rem"}}>
        <>{contents.length > 1 ?
          <Select
            value={index}
            defaultValue={index}
            onChange={(e) => {
              const nextIndex = Number(e.target.value)
              setIndex(nextIndex)
              if (nextIndex >= 0 && nextIndex <= 2) {
                setHashIndex(nextIndex)
              } else {
                setHashIndex(null)
              }
              window.location.hash = `#${nextIndex}`;
            }}
            sx={{
              fontSize: (theme) => theme.typography.h2.fontSize,
              fontWeight: (theme) => theme.typography.h2.fontWeight,
              color: (theme) => theme.typography.h2.color
            }}
          >
            {contents.map((content, xindex) => {
              return <MenuItem key={xindex} value={xindex}>{content.info.title}</MenuItem>
            })}
          </Select> :
          <Typography variant="h2">
            {content.info.title}
          </Typography>
        }</>
        {content.info.commemorations && content.info.commemorations.length > 0 &&
          <Typography variant="h3">
            {`${COMMEMORATION[lang as Locale]} `}
            {content.info.commemorations.map((observance, index) => {
              const title = getObservanceTitle(observance)
              const observanceId = typeof observance === "string" ? null : observance.id
              const canOpenProper = typeof observance === "string" ? false : observance.has_proper !== false
              return (
                <Fragment key={observanceId ?? `${title}-${index}`}>
                  {observanceId && canOpenProper ? (
                    <MyLink
                      href={`/${lang}/mass/${observanceId}${/^\d{4}-\d{2}-\d{2}$/.test(id) ? `?ref=calendar/${id}` : ""}`}
                      text={title}
                      widgetMode={widgetMode}
                    />
                  ) : title}
                  {index + 1 < content.info.commemorations.length && ", "}
                </Fragment>
              )
            })}
          </Typography>}
        <Box sx={{padding: "0.5rem"}}>
          <ArticleTags info={content.info} lang={lang} showIcon/>
        </Box>
        <>{content.info.description &&
          <Typography component="div" variant="body1" align="justify" sx={{padding: "0.5rem", hyphens: "auto"}}>
            <Md text={content.info.description} markdownNewlines={markdownNewlines}
                widgetMode={widgetMode}/>
          </Typography>}</>
        {content.info.supplements && content.info.supplements.length > 0 &&
          <Typography variant="body1" align="justify" sx={{padding: "0.5rem"}}>
            {`${MENUITEM_SUPPLEMENT[lang as Locale]}: `}
            {content.info.supplements.map((supplement, index) => {
              return (<Fragment key={index}>
                <MyLink href={`${supplement.path}?ref=${encodeURIComponent(supplementRef)}`} text={supplement.label}
                        widgetMode={widgetMode}/>
                {index + 1 < content.info.supplements.length && ", "}
              </Fragment>)
            })}
          </Typography>}
        {content.info.displaced && content.info.displaced.length > 0 &&
          <Typography variant="body1" align="justify" sx={{padding: "0.5rem"}}>
            {`${content.info.displaced.length === 1
              ? DISPLACED[lang as Locale].singular
              : DISPLACED[lang as Locale].plural}: `}
            {content.info.displaced.map((observance, index) => {
              const canOpenProper = observance.has_proper !== false
              return (<Fragment key={observance.id}>
                {observance.id && canOpenProper ? (
                  <MyLink
                    href={`/${lang}/mass/${observance.id}${/^\d{4}-\d{2}-\d{2}$/.test(id) ? `?ref=calendar/${id}` : ""}`}
                    text={observance.title}
                    widgetMode={widgetMode}/>
                ) : observance.title}
                {index + 1 < content.info.displaced.length && ", "}
              </Fragment>)
            })}
          </Typography>}

        <Box sx={{display: "grid"}}>
          {content.sections.map((section, index) => {
            return <BilingualSection
              key={"section-" + index}
              titleVernacular={section.label}
              titleLatin={section.id}
              body={section.body}
              singleColumnAsRubric={singleColumnAsRubric}
              bilingualLang={bilingualLang}
              markdownNewlines={markdownNewlines}
              widgetMode={widgetMode}
              registerItemRef={registerItemRef}
            />
          })}
        </Box>
      </Box>
      {isBilingual() && <BilingualSelector lang={lang} bilingualLang={bilingualLang}
                                           setBilingualLang={setBilingualLang}/>}
    </>
  )
}


const BilingualSection = ({
                            titleVernacular,
                            titleLatin,
                            body,
                            singleColumnAsRubric,
                            bilingualLang,
                            markdownNewlines,
                            widgetMode,
                            registerItemRef
                          }: {
  titleVernacular: string
  titleLatin: string
  body: Body
  singleColumnAsRubric: boolean
  bilingualLang: string
  markdownNewlines: boolean
  widgetMode: boolean
  registerItemRef: (slug: string | null) => (element: HTMLElement | null) => void
}) => {
  const isSmallScreen = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  const formatBody = () => {
    const paragraphs = [];
    for (const row of body) {
      const singleColumn = row.length === 1
      for (const [index, col] of row.entries()) {
        let bilingualLangClass = ""
        if (!singleColumn) {
          bilingualLangClass = (index === 0) ? xVernacular : xLatin
        }
        paragraphs.push({text: col, singleColumn: singleColumn, bilingualLangClass: bilingualLangClass})
      }
    }
    return paragraphs;
  }

  const showHeading = (headingLang: string) => {
    if (isSmallScreen) {
      if (headingLang === xLatin && !titleLatin) {
        return false
      }
      if (headingLang === xVernacular && !titleLatin) {
        return true
      }
      if (headingLang !== bilingualLang) {
        return false;
      }
    }
    return true
  }

  const titleVernacularSlug = slugify(titleVernacular) || null
  const itemRef = useMemo(() => registerItemRef(titleVernacularSlug), [registerItemRef, titleVernacularSlug])

  return (
    <Box ref={itemRef} sx={{
      display: isSmallScreen ? "block" : "inline-grid",
      gridTemplateColumns: isSmallScreen ? "unset" : "repeat(2, 1fr)"
    }}>
      <Typography
        variant="h4"
        className={xVernacular}
        sx={{
          display: (showHeading(xVernacular)) ? "block" : "none",
          px: "0.5rem",
          pt: "1rem"
        }}
      >
        {titleVernacular}
      </Typography>
      <Typography
        variant="h4"
        className={xLatin}
        lang="la"
        sx={{
          display: (showHeading(xLatin)) ? "block" : "none",
          px: "0.5rem",
          pt: "1rem"
        }}
      >
        {titleLatin}
      </Typography>
      <>{formatBody().map((paragraph, index) => (
        <BilingualSectionParagraph
          key={index}
          text={paragraph.text}
          singleColumn={paragraph.singleColumn}
          singleColumnAsRubric={singleColumnAsRubric}
          bilingualLang={bilingualLang}
          bilingualLangClass={paragraph.bilingualLangClass}
          markdownNewlines={markdownNewlines}
          widgetMode={widgetMode}
        />
      ))}</>
    </Box>
  )
}

const BilingualSectionParagraph = ({
                                     text,
                                     singleColumn,
                                     singleColumnAsRubric,
                                     bilingualLang,
                                     bilingualLangClass,
                                     markdownNewlines,
                                     widgetMode
                                   }: {
  text: string
  singleColumn: boolean
  singleColumnAsRubric: boolean
  bilingualLang: string
  bilingualLangClass: string
  markdownNewlines: boolean
  widgetMode: boolean
}) => {
  const show = (!(useMediaQuery((theme) => theme.breakpoints.down('sm')) && bilingualLangClass !== bilingualLang) || singleColumn);
  return (
    <Typography
      component="div"
      variant="body1"
      className={bilingualLangClass}
      lang={bilingualLangClass === xLatin ? "la" : undefined}
      align="justify"
      sx={{
        display: (show) ? "block" : "none",
        gridColumn: (singleColumn) ? "1 / span 2" : "unset",
        color: (singleColumn && singleColumnAsRubric) ? "secondary.main" : "text.primary",
        padding: "0.5rem",
        hyphens: "auto"
      }}
    >
      <Md text={text} markdownNewlines={markdownNewlines} widgetMode={widgetMode}/>
    </Typography>
  )
}

const BilingualSelector = ({lang, bilingualLang, setBilingualLang}: {
  lang: string
  bilingualLang: string,
  setBilingualLang: Dispatch<SetStateAction<string>>
}) => {
  const handleChange = (
    event: React.MouseEvent<HTMLElement>,
    newBilingualLang: string | null
  ) => {
    if (newBilingualLang !== null) {
      setBilingualLang(newBilingualLang);
    }
  }
  return (
    <ToggleButtonGroup
      sx={{
        display: {xs: 'block', sm: 'none'},
        position: "fixed",
        right: "20px",
        bottom: "calc(var(--cookie-consent-height, 0px) + 20px + env(safe-area-inset-bottom, 0px))",
        zIndex: (theme) => theme.zIndex.appBar - 1,
        opacity: 0.9,
        backgroundColor: "background.default"
      }}
      color="secondary"
      aria-label={lang === "pl" ? "Język tekstu" : "Text language"}
      value={bilingualLang}
      exclusive
      onChange={handleChange}
    >
      <ToggleButton value={xVernacular}>{lang.toUpperCase()}</ToggleButton>
      <ToggleButton value={xLatin}>LAT</ToggleButton>
    </ToggleButtonGroup>
  )
}
