/**
 * Чего нет в базе. Если пользователь об этом спрашивает, ассистент должен честно сказать,
 * что подтвердить нельзя (например, число мест), а не «обещать».
 */

export const DATA_LIMITS = {
  seats: {
    words: /\d\s*мест|местн|seat|miejsc|osobow/i,
    text: {
      en: 'The database has no seat count, so the number of seats cannot be confirmed. Check it in the original ad.',
      pl: 'W bazie nie ma liczby miejsc, więc nie da się jej potwierdzić. Trzeba sprawdzić w ogłoszeniu.',
      ru: 'В базе нет числа мест, поэтому его нельзя подтвердить. Это нужно проверить в объявлении.',
    },
  },
  drive: {
    words: /4[x×]4|awd|4wd|полн\p{L}*\s+привод|полнопривод\p{L}*|napęd\p{L}*(?:\s+na\s+(?:4|cztery|wszystkie))?|quattro|xdrive|4motion|all[\s-]wheel/iu,
    text: {
      en: 'The drive type (4x4/AWD) is not stored in the database.',
      pl: 'Rodzaj napędu (4x4) nie jest zapisany w bazie.',
      ru: 'Тип привода (4x4) в базе не хранится.',
    },
  },
  equipment: {
    words: /кондиционер|климат|klimatyz|air.?con|навигац|nawigac|isofix|подогрев|podgrzew|камер|kamer|парктроник|czujnik|leather|кож|skór/iu,
    text: {
      en: 'Equipment (air conditioning, navigation, etc.) is not stored as a filter; it can only be checked in the ad.',
      pl: 'Wyposażenie (klimatyzacja, nawigacja itd.) nie jest filtrem w bazie; trzeba sprawdzić w ogłoszeniu.',
      ru: 'Комплектация (кондиционер, навигация и т. п.) не хранится как фильтр; её нужно проверять в объявлении.',
    },
  },
  history: {
    words: /дтп|небит|bezwypadk|accident|владел|właściciel|owner|сервисн\p{L}* книж|serwis|service history|vin/iu,
    text: {
      en: 'Accident history, owners and service history are not in the database.',
      pl: 'Historii wypadków, właścicieli i serwisu nie ma w bazie.',
      ru: 'Истории ДТП, владельцев и обслуживания в базе нет.',
    },
  },
  consumption: {
    words: /расход|spalani|consumption|mpg|l\/100|литр\p{L}*\s+на\s+(?:сотн|100)/iu,
    text: {
      en: 'Fuel consumption is not stored in the database.',
      pl: 'Spalania nie ma w bazie.',
      ru: 'Расхода топлива в базе нет.',
    },
  },
  cargo: {
    words: /перевоз\p{L}*|возить\s+(?:оборудован|груз|инструмент|товар)|оборудован|грузоподъ[её]мн|объ[её]м\p{L}*\s+багажник|przewo[zż]\p{L}*|do\s+przewozu|sprzęt|ładownoś|pojemnoś\p{L}*\s+bagażnik|carry\p{L}*\s+(?:equipment|gear|cargo|tools)|haul\p{L}*\s+(?:equipment|gear|cargo|tools)|transport\p{L}*\s+(?:equipment|gear|cargo|tools)|for\s+(?:equipment|cargo|tools|hauling)|payload|trunk\s+volume|cargo\s+(?:space|capacity)/iu,
    text: {
      en: 'Trunk volume and payload capacity are not stored in the database, so results are matched by body type (cargo van / wagon).',
      pl: 'Pojemność bagażnika i ładowność nie są zapisane w bazie, więc wyniki są dobrane według nadwozia (dostawczy / kombi).',
      ru: 'Объём багажника и грузоподъёмность в базе не хранятся, поэтому подбор идёт по типу кузова (фургон / универсал).',
    },
  },
} as const

export type DataLimit = keyof typeof DATA_LIMITS
