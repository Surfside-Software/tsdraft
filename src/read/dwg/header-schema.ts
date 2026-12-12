// AC1032 header variables in file order (ODA spec chapter 9), including fields added in R2004,
// R2007, R2010 and R2013. Use system variable names where available.
import { f, num, R2004, R2007, R2010, R2013, type Field } from "./schema.ts";

const many = (
  type: "B" | "BS" | "BD" | "BL" | "RC" | "H" | "TV" | "3BD" | "2RD" | "CMC",
  names: string,
  from?: number,
): Field[] => names.split(" ").map((name) => f(name, type, from === undefined ? {} : { from }));

/** The fields from a format on. */
const since = (from: number, fields: readonly Field[]): Field[] =>
  fields.map((field) => ({ ...field, from }));

const ucs = (p: string): Field[] => [
  ...many("3BD", `${p}INSBASE ${p}EXTMIN ${p}EXTMAX`),
  ...many("2RD", `${p}LIMMIN ${p}LIMMAX`),
  f(`${p}ELEVATION`, "BD"),
  ...many("3BD", `${p}UCSORG ${p}UCSXDIR ${p}UCSYDIR`),
  f(`${p}UCSNAME`, "H"),
  f(`${p}UCSORTHOREF`, "H"),
  f(`${p}UCSORTHOVIEW`, "BS"),
  f(`${p}UCSBASE`, "H"),
  ...many(
    "3BD",
    `${p}UCSORGTOP ${p}UCSORGBOTTOM ${p}UCSORGLEFT ${p}UCSORGRIGHT ${p}UCSORGFRONT ${p}UCSORGBACK`,
  ),
];

export const HEADER_FIELDS: readonly Field[] = [
  f("REQUIREDVERSIONS", "BLL", { from: R2013 }),
  // AUDIT identifies and checks these four variables, unnamed in the spec.
  ...many("BD", "UXDWG UXLENI UXLENO UXAREA"),
  ...many("TV", "unknownText1 unknownText2 unknownText3 unknownText4"),
  ...many("BL", "unknownBl1 unknownBl2"),
  f("currentViewportEntityHeader", "H", { before: R2004 }),
  ...many("B", "DIMASO DIMSHO PLINEGEN ORTHOMODE REGENMODE FILLMODE QTEXTMODE PSLTSCALE LIMCHECK"),
  f("undocumentedBit", "B", { from: R2004 }),
  ...many(
    "B",
    "USRTIMER SKPOLY ANGDIR SPLFRAME MIRRTEXT WORLDVIEW TILEMODE PLIMCHECK VISRETAIN DISPSILH PELLIPSE",
  ),
  ...many("BS", "PROXYGRAPHICS TREEDEPTH LUNITS LUPREC AUNITS AUPREC ATTMODE PDMODE"),
  ...many("BL", "unknownBl3 unknownBl4 unknownBl5", R2004),
  ...many(
    "BS",
    "USERI1 USERI2 USERI3 USERI4 USERI5 SPLINESEGS SURFU SURFV SURFTYPE SURFTAB1 SURFTAB2 SPLINETYPE SHADEDGE SHADEDIF UNITMODE MAXACTVP ISOLINES CMLJUST TEXTQLTY",
  ),
  ...many(
    "BD",
    "LTSCALE TEXTSIZE TRACEWID SKETCHINC FILLETRAD THICKNESS ANGBASE PDSIZE PLINEWID USERR1 USERR2 USERR3 USERR4 USERR5 CHAMFERA CHAMFERB CHAMFERC CHAMFERD FACETRES CMLSCALE CELTSCALE",
  ),
  // MENUNAME persists past the documented R13–R18 range, usually as a single dot.
  f("MENUNAME", "TV"),
  ...many("BL", "TDCREATE_day TDCREATE_ms TDUPDATE_day TDUPDATE_ms"),
  ...many("BL", "unknownBl6 unknownBl7 unknownBl8", R2004),
  ...many("BL", "TDINDWG_day TDINDWG_ms TDUSRTIMER_day TDUSRTIMER_ms"),
  f("CECOLOR", "CMC"),
  f("HANDSEED", "XH"),
  ...many("H", "CLAYER TEXTSTYLE CELTYPE"),
  f("CMATERIAL", "H", { from: R2007 }),
  ...many("H", "DIMSTYLE CMLSTYLE"),
  f("PSVPSCALE", "BD"),
  ...ucs("P"),
  ...ucs(""),
  ...many("TV", "DIMPOST DIMAPOST"),
  ...many("BD", "DIMSCALE DIMASZ DIMEXO DIMDLI DIMEXE DIMRND DIMDLE DIMTP DIMTM"),
  ...many("BD", "DIMFXL DIMJOGANG", R2007),
  f("DIMTFILL", "BS", { from: R2007 }),
  f("DIMTFILLCLR", "CMC", { from: R2007 }),
  ...many("B", "DIMTOL DIMLIM DIMTIH DIMTOH DIMSE1 DIMSE2"),
  ...many("BS", "DIMTAD DIMZIN DIMAZIN"),
  f("DIMARCSYM", "BS", { from: R2007 }),
  ...many("BD", "DIMTXT DIMCEN DIMTSZ DIMALTF DIMLFAC DIMTVP DIMTFAC DIMGAP DIMALTRND"),
  f("DIMALT", "B"),
  f("DIMALTD", "BS"),
  ...many("B", "DIMTOFL DIMSAH DIMTIX DIMSOXD"),
  ...many("CMC", "DIMCLRD DIMCLRE DIMCLRT"),
  ...many(
    "BS",
    "DIMADEC DIMDEC DIMTDEC DIMALTU DIMALTTD DIMAUNIT DIMFRAC DIMLUNIT DIMDSEP DIMTMOVE DIMJUST",
  ),
  ...many("B", "DIMSD1 DIMSD2"),
  ...many("BS", "DIMTOLJ DIMTZIN DIMALTZ DIMALTTZ"),
  f("DIMUPT", "B"),
  f("DIMATFIT", "BS"),
  f("DIMFXLON", "B", { from: R2007 }),
  ...since(R2010, [
    f("DIMTXTDIRECTION", "B"),
    f("DIMALTMZF", "BD"),
    f("DIMALTMZS", "TV"),
    f("DIMMZF", "BD"),
    f("DIMMZS", "TV"),
  ]),
  ...many("H", "DIMTXSTY DIMLDRBLK DIMBLK DIMBLK1 DIMBLK2"),
  ...many("H", "DIMLTYPE DIMLTEX1 DIMLTEX2", R2007),
  ...many("BS", "DIMLWD DIMLWE"),
  ...many(
    "H",
    "blockControl layerControl styleControl linetypeControl viewControl ucsControl vportControl appidControl dimstyleControl",
  ),
  f("viewportEntityHeaderControl", "H", { before: R2004 }),
  ...many("H", "groupDictionary mlineStyleDictionary namedObjectsDictionary"),
  ...many("BS", "TSTACKALIGN TSTACKSIZE"),
  ...many("TV", "HYPERLINKBASE STYLESHEET"),
  ...many("H", "layoutDictionary plotSettingsDictionary plotStyleDictionary"),
  ...many("H", "materialDictionary colorDictionary", R2004),
  f("visualStyleDictionary", "H", { from: R2007 }),
  f("unknownHandle", "H", { from: R2013 }),
  // CELWEIGHT, ENDCAPS, JOINSTYLE, LWDISPLAY, XEDIT, EXTNAMES, PSTYLEMODE and OLESTARTUP.
  f("flags", "BL"),
  ...many("BS", "INSUNITS CEPSNTYPE"),
  f("CPSNID", "H", { when: (r) => num(r, "CEPSNTYPE") === 3 }),
  ...many("TV", "FINGERPRINTGUID VERSIONGUID"),
  ...many("RC", "SORTENTS INDEXCTL HIDETEXT XCLIPFRAME DIMASSOC HALOGAP", R2004),
  ...many("BS", "OBSCUREDCOLOR INTERSECTIONCOLOR", R2004),
  ...many("RC", "OBSCUREDLTYPE INTERSECTIONDISPLAY", R2004),
  f("PROJECTNAME", "TV", { from: R2004 }),
  ...many("H", "paperSpaceBlock modelSpaceBlock ltypeByLayer ltypeByBlock ltypeContinuous"),
  ...since(R2007, [
    f("CAMERADISPLAY", "B"),
    ...many("BL", "unknownBl9 unknownBl10"),
    ...many("BD", "unknownBd5 STEPSPERSEC STEPSIZE DWFPREC3D LENSLENGTH CAMERAHEIGHT"),
    ...many("RC", "SOLIDHIST SHOWHIST"),
    ...many("BD", "PSOLWIDTH PSOLHEIGHT LOFTANG1 LOFTANG2 LOFTMAG1 LOFTMAG2"),
    f("LOFTPARAM", "BS"),
    f("LOFTNORMALS", "RC"),
    ...many("BD", "LATITUDE LONGITUDE NORTHDIRECTION"),
    f("TIMEZONE", "BL"),
    ...many("RC", "LIGHTGLYPHDISPLAY TILEMODELIGHTSYNCH DWFFRAME DGNFRAME"),
    // Clearing this bit changes $REALWORLDSCALE in DXF.
    f("REALWORLDSCALE", "B"),
    f("INTERFERECOLOR", "CMC"),
    ...many("H", "INTERFEREOBJVS INTERFEREVPVS DRAGVS"),
    f("CSHADOW", "RC"),
    f("unknownBd6", "BD"),
  ]),
];
