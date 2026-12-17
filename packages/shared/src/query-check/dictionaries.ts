/**
 * Словари для проверки запроса: разговорные названия марок, цвета, города, числа словами.
 * Чтобы научить ассистента новому слову («бумер», «каптюр»), достаточно дописать его сюда.
 */
import type { BodyType } from '../catalog'
import type { CarSearchParams } from '../search'

/** Разговорные и русские названия марок. Остальное ловит soundKey (тойота ≈ toyota). */
export const BRAND_ALIASES: Record<string, string[]> = {
  bmw: ['бмв', 'бэха', 'беха', 'бэшка', 'бумер', 'бимер', 'beemer', 'bimmer', 'beemka', 'bemka', 'bmka'],
  'mercedes-benz': ['mercedes', 'мерседес', 'мерс', 'мерин', 'merc', 'mercol', 'benz'],
  volkswagen: ['vw', 'фольксваген', 'фольц', 'фольк', 'volks', 'фв'],
  skoda: ['skodzina'],
  hyundai: ['хендай', 'хундай', 'hiundai'],
  peugeot: ['пежо', 'pezot', 'peżot'],
  renault: ['рено', 'reno'],
  citroen: ['ситроен'],
  kia: ['киа', 'кия'],
  dacia: ['дачия', 'дачиа'],
  volvo: ['вольво'],
}

/** Модели, которые по звучанию не совпадают с латинским названием. */
export const MODEL_ALIASES: Record<string, string[]> = {
  'bmw/seria 1': ['1 series', 'series 1', 'серия 1', '1 серия', '1 серии', '1 серию', 'единичка', 'serii 1', '1 serii'],
  'bmw/seria 3': ['3 series', 'series 3', 'серия 3', '3 серия', '3 серии', '3 серию', 'трешка', 'трёшка', 'serii 3', '3 serii', 'trójka'],
  'bmw/seria 5': ['5 series', 'series 5', 'серия 5', '5 серия', '5 серии', '5 серию', 'пятерка', 'пятёрка', 'serii 5', '5 serii', 'piątka'],
  'mercedes-benz/klasa a': ['a class', 'a-class', 'а класс', 'а-класс'],
  'mercedes-benz/klasa c': ['c class', 'c-class', 'ц класс', 'с класс', 'с-класс', 'ц-класс', 'цешка'],
  'mercedes-benz/klasa e': ['e class', 'e-class', 'е класс', 'е-класс', 'ешка'],
  'mercedes-benz/klasa v': ['v class', 'v-class', 'вито', 'v-класс'],
  'renault/megane': ['меган'],
  'renault/captur': ['каптюр', 'каптур'],
  'renault/scenic': ['сценик'],
  'kia/ceed': ['сид'],
  'kia/sportage': ['спортейдж', 'спортаж'],
  'hyundai/tucson': ['туссан', 'тусан'],
  'honda/jazz': ['джаз'],
  'dacia/jogger': ['джоггер'],
  'toyota/rav4': ['рав4', 'рав 4'],
  'toyota/c-hr': ['chr', 'с-хр', 'схр'],
  'skoda/kodiaq': ['кодиак'],
  'skoda/karoq': ['карок'],
  'volkswagen/id.3': ['id3', 'ид3'],
  'bmw/x1': ['х1'],
  'bmw/x3': ['х3'],
  'bmw/x5': ['х5'],
  'bmw/z4': ['з4'],
  'audi/q3': ['ку3', 'кью3'],
  'audi/q5': ['ку5', 'кью5'],
  'audi/q7': ['ку7', 'кью7'],
  'volvo/xc60': ['хс60', 'хс 60'],
  'volvo/xc90': ['хс90', 'хс 90'],
  'mazda/cx-5': ['сх5', 'сх 5', 'сх-5', 'cx5', 'cx 5'],
  'mazda/mx-5': ['мх5', 'мх-5', 'mx5'],
  'honda/cr-v': ['срв', 'црв', 'crv', 'cr v'],
  'mercedes-benz/glc': ['глц'],
  'kia/ev6': ['ев6'],
}

/** «Немецкая машина» — это тоже указание на марки. */
export const BRAND_GROUPS: { words: RegExp; brands: string[] }[] = [
  { words: /немец|niemieck|german/i, brands: ['audi', 'bmw', 'mercedes-benz', 'volkswagen', 'opel'] },
  { words: /япон|japo[nń]|japan/i, brands: ['toyota', 'honda', 'mazda', 'nissan'] },
  { words: /корей|korea[nń]?|korean/i, brands: ['kia', 'hyundai'] },
  { words: /франц|francu|french/i, brands: ['renault', 'peugeot', 'citroen'] },
  { words: /шведск|szwedz|swedish/i, brands: ['volvo'] },
]

/** Марки, которых нет в базе. Лучше честно сказать, чем показать случайные машины. */
export const MISSING_BRANDS = ['porsche', 'lada', 'jeep', 'subaru', 'suzuki', 'mitsubishi', 'lexus', 'jaguar',
  'land rover', 'mini', 'seat', 'alfa romeo', 'dodge', 'chevrolet', 'cupra', 'ferrari', 'lamborghini',
  'порше', 'лада', 'жигули', 'джип', 'субару', 'сузуки', 'митсубиси', 'лексус', 'ягуар', 'феррари']

export const COLOR_WORDS: { color: NonNullable<CarSearchParams['colors']>[number]; prefixes: string[]; exact?: string[] }[] = [
  { color: 'czarny', prefixes: ['czarn', 'черн', 'чёрн', 'black'] },
  { color: 'biały', prefixes: ['biał', 'bial', 'бел', 'white'] },
  { color: 'srebrny', prefixes: ['srebr', 'серебр', 'silver'] },
  { color: 'szary', prefixes: ['szar', 'grey', 'gray'], exact: ['серый', 'серая', 'серое', 'серого', 'серую', 'серые', 'серых'] },
  { color: 'czerwony', prefixes: ['czerw', 'красн'], exact: ['red'] },
  { color: 'niebieski', prefixes: ['niebiesk', 'голуб', 'синий', 'синяя', 'синее', 'синюю', 'синие', 'blue'] },
  { color: 'granatowy', prefixes: ['granat', 'navy'] },
  { color: 'zielony', prefixes: ['zielon', 'зелен', 'зелён', 'green'] },
  { color: 'brązowy', prefixes: ['brąz', 'braz', 'коричн', 'brown'] },
  { color: 'beżowy', prefixes: ['beżow', 'bezow', 'бежев', 'beige'] },
  { color: 'żółty', prefixes: ['żółt', 'zolt', 'желт', 'жёлт', 'yellow'] },
  { color: 'pomarańczowy', prefixes: ['pomarańcz', 'pomarancz', 'оранж', 'orange'] },
  { color: 'bordowy', prefixes: ['bordow', 'бордов', 'maroon', 'burgund'] },
]

/** Названия городов по-русски и по-английски; польские формы («w Krakowie») ловим по началу слова. */
export const CITY_RU: Record<string, string[]> = {
  Warszawa: ['варшав', 'warsaw'], Kraków: ['краков', 'cracow'], Wrocław: ['вроцлав'], Łódź: ['лодз'], Poznań: ['познан'],
  Gdańsk: ['гданьск', 'гданск'], Szczecin: ['щецин'], Bydgoszcz: ['быдгощ'], Lublin: ['люблин'],
  Białystok: ['белосток', 'bialymstok'], Katowice: ['катовиц'], Gdynia: ['гдын'], Rzeszów: ['жешув'],
  Toruń: ['торун'], Kielce: ['кельц'], Olsztyn: ['ольштын'], Opole: ['ополе', 'ополь'],
  Koszalin: ['кошалин'], Słupsk: ['слупск'],
}

/** Как пользователи называют кузов. Ищем с начала слова, окончание любое («универсалы», «kombiaki»). */
export const BODY_WORDS: Record<BodyType, string[]> = {
  sedan: ['седан', 'sedan', 'limuzyn'],
  kombi: ['kombi', 'универсал', 'estate', 'wagon', 'touring'],
  // «offroad», «ofroad», «off-road», «terenówka», «auto w teren», «4x4», «для бездорожья»
  suv: ['suv', 'внедорожник', 'кроссовер', 'джип', 'crossover', 'terenow', 'terenówk', 'of+[- ]?road', 'оф+[- ]?ро[уа]д', 'бездорож',
    'w teren(?!\\p{L})', 'w terenie(?!\\p{L})(?!\\s+zabudowan)', '4[x×х]4(?!\\d)'],
  hatchback: ['hatchback', 'хэтчбек', 'хетчбек', 'хечбек', 'hatch'],
  coupe: ['coupe', 'coupé', 'купе'],
  kabriolet: ['kabriolet', 'кабриолет', 'convertible', 'cabrio', 'roadster', 'родстер'],
  minivan: ['minivan', 'минивэн', 'минивен', 'mpv', 'микроавтобус'],
  dostawczy: ['dostawcz', 'фургон', 'коммерческ', 'komercyjn', 'commercial', 'грузов', 'cargo van', 'delivery van', 'бус', 'bus(?:a|em|ie|ik|y)?(?!\\p{L})'],
}

/** Для семьи без числа людей подходят эти кузова — один минивэн навязывать нельзя. */
export const FAMILY_BODIES: BodyType[] = ['kombi', 'suv', 'minivan']

/** Для перевозки оборудования/груза подходят реальные вместительные кузова каталога (не хэтчбек/седан). */
export const CARGO_BODIES: BodyType[] = ['dostawczy', 'kombi']

/** Для города / компактного авто подходит хэтчбек (а не грузовой фургон). */
export const CITY_BODIES: BodyType[] = ['hatchback']

/** Сколько мест реально бывает у кузова (по максимуму). */
export const MAX_SEATS: Record<BodyType, number> = {
  kabriolet: 4, coupe: 4, hatchback: 5, sedan: 5, kombi: 7, suv: 7, minivan: 9, dostawczy: 9,
}

export const NUMBER_WORDS: Record<string, number> = {
  два: 2, двух: 2, двое: 2, три: 3, трех: 3, трёх: 3, трое: 3, четыре: 4, четырех: 4, четырёх: 4, четверо: 4,
  пять: 5, пяти: 5, пятеро: 5, пятью: 5, шесть: 6, шести: 6, шестеро: 6, семь: 7, семи: 7, семеро: 7,
  восемь: 8, восьми: 8, девять: 9, девяти: 9,
  dwa: 2, dwie: 2, dwoje: 2, trzy: 3, troje: 3, cztery: 4, czworo: 4, pięć: 5, pięcioro: 5, sześć: 6,
  sześcioro: 6, siedem: 7, trojgiem: 3, czworgiem: 4, pięciorgiem: 5, sześciorgiem: 6, siedmiu: 7, siedmioro: 7, osiem: 8, ośmiu: 8, dziewięć: 9,
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
}
