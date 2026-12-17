import { EXTRA } from './i18n-extra'

export const locales = ['pl'] as const
export type Locale = (typeof locales)[number]
export const DEFAULT_LOCALE: Locale = 'pl'
export const LOCALE_COOKIE = 'carsearch-locale'

export function parseLocale(value: string | undefined | null): Locale {
  return locales.find((locale) => locale === value?.toLowerCase().split('-')[0]) ?? DEFAULT_LOCALE
}

const pl = {
  loginLinkSent: 'Sprawdź pocztę i otwórz link, aby dokończyć logowanie.',
  siteDescription: 'Znajdź samochód przez rozmowę z CarSearch.',
  language: 'Język', newChat: 'Nowy czat', newConversation: 'Nowa rozmowa',
  deleteChat: 'Usuń czat', logout: 'Wyloguj się', admin: 'Administracja', backToChat: 'Wróć do czatu',
  heroTitle: 'Znajdź następny samochód, po prostu pytając',
  heroDescription: 'Opisz, czego szukasz, a CarSearch znajdzie pasujące auta.',
  suggestions: ['Czerwone BMW', 'Automat do 30 000 zł', 'Kombi z dieslem', 'Toyota do 100 000 km'],
  promptPlaceholder: 'Opisz samochód, którego szukasz…',
  promptHelp: 'Enter: wyślij · Shift+Enter: nowy wiersz', send: 'Wyślij wiadomość',
  noImage: 'Brak zdjęcia',
  foundCars: 'Znaleziono {total} aut w katalogu. Wyświetlam {shown} wyników.',
  noCars: 'Nie znaleziono pasujących aut. Spróbuj zmienić kryteria wyszukiwania.',
  modelBusy: 'Model jest chwilowo przeciążony', answerFailed: 'Nie udało się uzyskać odpowiedzi',
  quotaExceeded: 'Wyczerpano bezpłatny limit modelu', quotaHint: 'Model osiągnął limit użycia. Spróbuj ponownie po jego odnowieniu.',
  tryLater: 'Spróbuj ponownie za minutę.', tryAgain: 'Spróbuj ponownie.', retry: 'Ponów',
  verifyBanner: 'Potwierdź adres {email}, aby korzystać z czatu. Otwórz link z wiadomości e-mail.',
  sent: 'Wysłano', sending: 'Wysyłanie…', resend: 'Wyślij ponownie',
  signIn: 'Zaloguj się', welcomeBack: 'Witaj ponownie w CarSearch.',
  email: 'E-mail', password: 'Hasło', signingIn: 'Logowanie…',
  forgotPassword: 'Nie pamiętasz hasła?', noAccount: 'Nie masz konta?', register: 'Zarejestruj się',
  createAccount: 'Utwórz konto', createAccountHint: 'Zacznij szukać następnego samochodu.',
  creating: 'Tworzenie konta…', haveAccount: 'Masz już konto?',
  resetPassword: 'Zresetuj hasło', resetSent: 'Jeśli konto istnieje, wysłaliśmy link do zresetowania hasła.',
  resetHint: 'Podaj adres e-mail, a wyślemy link do zmiany hasła.', sendReset: 'Wyślij link',
  backToSignIn: 'Wróć do logowania', newPasswordTitle: 'Ustaw nowe hasło',
  newPasswordHint: 'Wybierz nowe hasło do swojego konta.', newPassword: 'Nowe hasło',
  confirmPassword: 'Potwierdź nowe hasło', resetting: 'Resetowanie…',
  invalidResetLink: 'Link jest nieprawidłowy lub niekompletny. Poproś o nowy.',
  passwordsMismatch: 'Hasła nie są takie same.',
  emailVerification: 'Potwierdzenie adresu e-mail', verifying: 'Potwierdzanie adresu e-mail…',
  verified: 'Adres e-mail został potwierdzony. Możesz korzystać z czatu.',
  invalidVerifyLink: 'Link potwierdzający jest nieprawidłowy lub wygasł.', goToApp: 'Przejdź do aplikacji',
  users: 'Użytkownicy', role: 'Rola', verifiedColumn: 'Potwierdzony', yes: 'tak', no: 'nie',
  roleUser: 'Użytkownik',
  cars: 'Samochody', of: 'z', name: 'Nazwa', brand: 'Marka', year: 'Rok',
  price: 'Cena (zł)', mileage: 'Przebieg (km)',
  invalidCredentials: 'Nieprawidłowy e-mail lub hasło.', registrationFailed: 'Rejestracja nie powiodła się. Spróbuj ponownie.',
  emailRegistered: 'Ten adres e-mail jest już zarejestrowany.', invalidToken: 'Link jest nieprawidłowy lub wygasł.',
  resendFailed: 'Nie udało się wysłać wiadomości. Spróbuj ponownie później.',
  transmissionManual: 'Manualna', transmissionAutomatic: 'Automatyczna', transmissionSemi: 'Półautomatyczna',
  fuelPetrol: 'Benzyna', fuelDiesel: 'Diesel', fuelHybrid: 'Hybryda', fuelElectric: 'Elektryczny', fuelLpg: 'LPG',
  emptyChats: 'Twoje rozmowy pojawią się tutaj', aiInsights: 'Statystyki AI',
  guestInfo: 'Przeglądasz jako gość. Historia jest przechowywana w tej przeglądarce przez 7 dni.',
  guest: 'Gość', saveAccount: 'Zapisz konto', continueGuest: 'Kontynuuj bez konta',
  activeListings: 'aktywnych ogłoszeń', newIn24h: 'nowych w 24 h', brands: 'marek',
  thinking: 'Myślę…', analysingPrices: 'Analizuję ceny rynkowe…', searchingListings: 'Szukam ogłoszeń…',
  matches: '{shown} z {total} wyników', hideQuery: 'Ukryj zapytanie', showQuery: 'Pokaż zapytanie', showMore: 'Pokaż więcej',
  goodPrice: 'Dobra cena', fairPrice: 'Uczciwa cena', aboveMarket: 'Powyżej rynku',
  marketMedian: 'Mediana cen podobnych aut: {price}',
  somethingWrong: 'Wystąpił błąd', failedResponse: 'Nie udało się uzyskać odpowiedzi. Spróbuj ponownie.',
  confirmEmailUseChat: 'Potwierdź adres e-mail, aby korzystać z czatu — wysłaliśmy link na {email}.',
  adminsOnly: 'Tylko dla administratorów', adminInsightsHint: 'Zaloguj się na konto administratora, aby zobaczyć statystyki asystenta.',
  demoListing: 'Ogłoszenie demonstracyjne — dane syntetyczne do pracy dyplomowej, nie prawdziwa oferta.',
  listingRemoved: 'To ogłoszenie zostało usunięte (sprzedane).', description: 'Opis',
  productionYear: 'Rok produkcji', generation: 'Generacja', version: 'Wersja', trim: 'Wyposażenie',
  mileageLabel: 'Przebieg', fuel: 'Paliwo', transmission: 'Skrzynia biegów', power: 'Moc',
  engineCapacity: 'Pojemność silnika', bodyType: 'Nadwozie', doors: 'Drzwi', color: 'Kolor', location: 'Lokalizacja',
  insightsSubtitle: 'Jak model korzysta z narzędzi — ostatnie {days} dni',
  requests: 'Zapytania', usersHint: '{count} użytkowników', medianResponse: 'Mediana czasu odpowiedzi',
  toolCallsPerAnswer: 'Wywołania narzędzi / odpowiedź', withoutTools: '{count} bez narzędzi', errors: 'Błędy',
  errorHint: 'limity i błędy API', searchCalls: 'Wywołania wyszukiwania', avgDbTime: 'średni czas bazy {time}',
  zeroResultSearches: 'Wyszukiwania bez wyników', zeroResultHint: 'model rozluźnia filtry',
  selfCorrection: 'Samokorekta', selfCorrectionHint: 'odpowiedzi z > 1 wyszukiwaniem',
  tokensPerAnswer: 'Tokeny / odpowiedź', outputTokens: 'wyjście {count}',
  mostRequestedBrands: 'Najczęściej szukane marki', fuelTypes: 'Rodzaje paliwa', bodyTypes: 'Typy nadwozia',
  toolsUsed: 'Użyte narzędzia', userLanguages: 'Języki użytkowników', models: 'Modele',
  recentRequests: 'Ostatnie zapytania', time: 'Czas', userMessage: 'Wiadomość użytkownika',
  toolCallsDetails: 'Narzędzia (parametry → wyniki)', latency: 'Opóźnienie',
  noRequestsYet: 'Brak zapytań — zapytaj asystenta.', noDataYet: 'Brak danych',
  modelKeyInvalid: 'Brak klucza modelu AI lub jest nieprawidłowy. Sprawdź .env.',
  listingsUnavailable: 'Usługa ogłoszeń jest niedostępna.',
  assistantFailed: 'Asystent nie mógł odpowiedzieć. Spróbuj ponownie.',
  ...EXTRA.pl,
}

type Translation = typeof pl
export const translations: Record<Locale, Translation> = { pl }
export type TranslationKey = keyof Translation

export function translate(locale: Locale, key: TranslationKey, values?: Record<string, string | number>): string {
  const value = translations[locale][key]
  if (Array.isArray(value)) return value.join(', ')
  return String(value).replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name] ?? `{${name}}`))
}

const carTerms: Record<Locale, Record<string, string>> = {
  pl: { Manual: 'manualna', Automatic: 'automatyczna', 'Semi-Automatic': 'półautomatyczna' },
}

export function translateCarTerm(locale: Locale, value: string | null | undefined): string {
  return value ? (carTerms[locale][value] ?? value) : ''
}
