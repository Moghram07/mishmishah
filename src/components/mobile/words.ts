import { useI18n } from "@/lib/i18n/I18nProvider";

/*
  The new phone journey's words (a prototype, branch mobile-new) — kept here
  until it is approved, so the site's dictionary is not touched for it.
*/
const WORDS = {
  ar: {
    fabric: "القماش",
    fabrics: "الأقمشة",
    design: "التصميم",
    share: "مشاركة",
    save: "حفظ الصورة",
    back: "رجوع",
    close: "إغلاق",
    her: "لها",
    him: "له",
    customise: "تخصيص",
    skin: "لون البشرة",
    startOver: "البدء من جديد",
    confirm: "تأكيد",
    cancel: "إلغاء",
    done: "تم",
    undo: "تراجع",
    undone: "تم التراجع",
    redo: "إعادة",
    pinch: "قرّب بإصبعين",
    all: "الكل",
    seeIt: "شوفه على تصميم",
    realSize: "بالحجم الحقيقي",
    type: "النوع",
    width: "العرض",
    source: "المصدر",
    real: "قماش حقيقي",
    sample: "عيّنة",
    cm: "سم",
    menu: "القائمة",
    feedback: "تجريبي · شاركنا رأيك",
    language: "English",
    piece: "القطعة",
    notFound: "القماش غير موجود",
  },
  en: {
    fabric: "Fabric",
    fabrics: "Fabrics",
    design: "Design",
    share: "Share",
    save: "Save image",
    back: "Back",
    close: "Close",
    her: "For her",
    him: "For him",
    customise: "Customise",
    skin: "Skin tone",
    startOver: "Start over",
    confirm: "Confirm",
    cancel: "Cancel",
    done: "Done",
    undo: "Undo",
    undone: "Undone",
    redo: "Redo",
    pinch: "Pinch to zoom",
    all: "All",
    seeIt: "See it on a design",
    realSize: "Real size",
    type: "Type",
    width: "Width",
    source: "Source",
    real: "Real fabric",
    sample: "Sample",
    cm: "cm",
    menu: "Menu",
    feedback: "Beta · Send feedback",
    language: "العربية",
    piece: "Piece",
    notFound: "Fabric not found",
  },
} as const;

export type MobileWords = { [K in keyof (typeof WORDS)["ar"]]: string };

export function useWords(): MobileWords {
  const { locale } = useI18n();
  return WORDS[locale];
}
