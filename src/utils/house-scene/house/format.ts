/**
 * Zapis domu: jeden plik `house.json`, z którego silnik rysuje wszystko. Tego pliku nie trzeba znać z kodu:
 * każde pole jest opisane tutaj, a gotowy przykład leży w `examples/`.
 *
 * Centymetry. x rośnie w prawo, z rośnie w stronę ulicy (patrzymy na dom od ulicy, więc ogród ma najmniejsze z).
 * Prostokąt = [x od, x do, z od, z do].
 */
import type { Item, ItemIcon, Triple } from "./item"
export type { Triple }
export type Point = readonly [x: number, z: number]
export type Rect = readonly [x0: number, x1: number, z0: number, z1: number]

/** Wykończenie ściany od zewnątrz. */
export type Skin = "plaster" | "wood" | "graphite"
export type FloorKind = "oak" | "chevron" | "tile" | "slab" | "concrete"
/** Przeznaczenie pokoju: wybiera ikonę, zwykłą lampę i to, co karta w nim pokazuje. */
export type RoomKind = "hall" | "stairs" | "living" | "dining" | "kitchen" | "pantry" | "bathroom" | "bedroom" | "kid" | "office" | "wardrobe" | "utility" | "garage" | "void"

/** Ściana wzdłuż osi, podana linią przez środek. Na końcach sama wydłuża się o pół grubości, więc narożniki się domykają. */
export interface WallSpec { id: string; from: Point; to: Point; thick: number; outside?: Skin
  /** Wnęka z deskami obejmująca otwory tej ściany parteru: głębokość w cm i kolor desek. */
  niche?: { depth: number; color?: string }
  /** Rama wokół ściany parteru, aż pod dach: szerokość i wysunięcie w cm. */
  frame?: { width: number; depth: number } }

/**
 * Otwór w ścianie. `at` = odległość od początku ściany (`from`) do początku otworu, `low` i `high` nad podłogą tego piętra.
 * - `window`: okno; `sliding`: drzwi tarasowe, przesuwne albo otwierane; `glass`: szklana ścianka bez czujnika
 * - `door`: skrzydło na zawiasie; `gap`: samo przejście
 * Okno narożne to dwa otwory `window`, `glass` albo `sliding` w dwóch ścianach, które dochodzą do ich wspólnego końca: `at` równe 0 albo `at + width` równe długości ściany. W narożniku zostaje wtedy sam słupek.
 * - `entry`: drzwi wejściowe, w ścianie od ulicy; `passage`: przejście do garażu; `garage`: brama garażowa
 */
export interface OpeningSpec {
  id: string
  wall: string
  kind: "window" | "sliding" | "glass" | "door" | "gap" | "entry" | "passage" | "garage"
  at: number
  width: number
  low?: number
  high?: number
  name?: string
  /** Na ile równych kwater dzieli się okno. */
  panes?: number
  /** Własne podziały zamiast równych: `posts` = słupki, licząc od początku otworu, `rails` = poprzeczki, wysokość nad podłogą. */
  posts?: number[]
  rails?: number[]
  /** O ile szyba jest odsunięta od zwykłego miejsca w głębi ściany: na minusie w lewo albo w stronę ogrodu. */
  shift?: number
  /** Drzwi: przy którym końcu otworu jest zawias, licząc od lewej albo od ogrodu. Przy przesuwnych strona, w którą się odsuwają. */
  hinge?: "start" | "end"
  /** Drzwi: pokój, do którego otwiera się skrzydło, albo "outside". */
  into?: string
  look?: "cream" | "graphite" | "veneer"
  /** Okno w szczycie: górna krawędź idzie pod skosem dachu. */
  gable?: boolean
  /** `sliding`: która kwatera się przesuwa, licząc od zera. */
  sash?: number
  /** `sliding`: o ile centymetrów się odsuwa. Bez wpisu prawie na całą swoją szerokość. */
  slide?: number
  /** `sliding`: otwiera się na zawiasach jak drzwi balkonowe, zamiast przesuwać. */
  swing?: boolean
  /** `sliding` ze `swing`: 1 = otwiera się tylko skrzydło od strony `hinge`. Bez wpisu oba skrajne. */
  wings?: 1 | 2
  /** `entry`: szerokość skrzydła, gdy otwór jest szerszy; reszta to doświetle. */
  leaf?: number
  /** `door`: chowa się w ścianę zamiast otwierać. */
  pocket?: boolean
  /** `door`: przesuwa się po ścianie, od strony pokoju z `into`. */
  rail?: boolean
  /** `door`: o ile stopni się otwiera, gdy coś mu przeszkadza. */
  angle?: number
  /** `door`: skrzydła nie ma, dopóki nie dostanie czujnika. */
  optional?: boolean
  /** Pokój, przy którym karta pokazuje czujnik. Bez wpisu ten, do którego prowadzą drzwi. */
  room?: string
}

/** Dodatkowa bryła budynku: belka, słup, obudowa, balustrada, szafa pod skosem. */
export interface DetailSpec { over: Rect; low: number; high: number; look: Skin | "metal" | "glass" | "deck" | "paving" | "wall" | "closet"; /** Ucięta skosem dachu. */ roof?: boolean }

export interface RoomSpec {
  id: string
  name: string
  kind: RoomKind
  floor: FloorKind
  /** Światło między ścianami, bez ścian. Pokój w kształcie L to dwa prostokąty. Pokoje bez ściany między sobą mają wspólną krawędź. */
  inside: Rect[]
  /** Powierzchnia z projektu; bez niej liczona z `inside`. */
  area?: number
  /** Skąd i dokąd patrzy kamera w pokoju. Bez wpisu: z rogu po przekątnej. */
  eye?: Point
  look?: Point
  /** Z której strony patrzy pierwszy widok pokoju na rzucie: ćwierćobroty od ulicy, np. 2 = od ogrodu, gdy od ulicy zasłania szafa. */
  side?: 0 | 1 | 2 | 3
  /** Menu pokoju: encje i przedmioty (`item.` i jego `id`) po kolei. Bez wpisu karta układa je sama. */
  menu?: string[]
  /** Lampa: wygląd, miejsce i o ile zwisa. */
  lamp?: { style?: "plain" | "pendant" | "dome" | "globes" | "bar" | "spot" | "tubes" | "small"; at?: Point; drop?: number }
}
export interface LevelSpec { id: "ground" | "upper"; name: string; walls: WallSpec[]; openings: OpeningSpec[]; rooms: RoomSpec[] }

/** Dach dwuspadowy nad obrysem `over`. `ridge` = wzdłuż której osi biegnie kalenica, `eaves` = wysokość dachówki nad krawędzią obrysu. */
export interface RoofSpec {
  over: Rect; ridge: "x" | "z"; pitch: number; eaves: number; thick?: number; skylights?: Rect[]
  /** Gdzie poddasze ma pod kalenicą płaski sufit; poza tymi miejscami widać sam skos. Bez wpisu wszędzie. */
  ceilings?: Rect[]
}
export type RoofSide = "x-" | "x+" | "z-" | "z+"
/** Dach narysowany w kreatorze nad wskazaną powierzchnią. Może ich być wiele, każdy inny. */
export interface RoofArea {
  id: string
  /** Nad którym piętrem leży. */
  level: "ground" | "upper"
  /** Obrys po zewnętrznych ścianach; okap wystaje poza niego. */
  over: Rect
  /** Ile spadków; 0 = płaski. */
  slopes: 0 | 1 | 2 | 4
  /** Kierunek kalenicy przy dwóch spadkach. Bez wpisu wzdłuż dłuższego boku. */
  ridge?: "x" | "z"
  /** Strona, w którą opada dach z jednym spadkiem. Bez wpisu ogród. */
  low?: RoofSide
  /** Nachylenie w stopniach. */
  pitch?: number
  /** Okap w cm; bez wpisu 40. */
  overhang?: number
  /** Wysokość ściany pod okapem, od podłogi tego piętra. Bez wpisu tyle, co sufit. */
  high?: number
  color?: string
}
/** Panele ułożone w kreatorze na narysowanym dachu. Połać wybiera się sama: ta, na której leży środek. Panele, które wystają poza połać, się nie rysują. */
export interface PanelField {
  id: string
  roof: string
  /** Środek na planie. */
  at: Point
  /** Ile obok siebie i ile rzędów. */
  columns: number
  rows: number
  /** Na połaci bez wpisu stoją pionowo, a na płaskim dachu leżą poziomo. */
  turned?: boolean
  /** W którą stronę patrzą na płaskim dachu; bez wpisu w stronę ulicy. */
  face?: RoofSide
}
/** Kuchnia narysowana w kreatorze jako obszar: blat z szafkami, wyspa albo wysoka zabudowa. */
export interface KitchenSpec {
  id: string
  kind: "counter" | "island" | "tall"
  level: "ground" | "upper"
  over: Rect
  /** Strona z drzwiczkami; bez wpisu ta naprzeciwko najbliższej ściany. */
  front?: RoofSide
  /** Wysokość w cm; bez wpisu 92, a wysoka zabudowa do sufitu. */
  high?: number
  look?: "wood" | "white" | "sand" | "green" | "graphite"
  top?: "quartz" | "white" | "black" | "wood"
  /** Środek zlewu i płyty: ile cm od lewego końca, patrząc na drzwiczki. */
  sink?: number
  hob?: number
  /** Piekarnik pod płytą. */
  oven?: boolean
  /** Szafki wiszące nad blatem; omijają okna. */
  hanging?: boolean
  /** Co jest w wysokiej zabudowie; bez wpisu same szafki. */
  fill?: "fridge" | "oven"
}
/** Urządzenie, które ma swoje miejsce w scenie. */
export type DeviceId = "suv" | "sedan" | "wallbox" | "septic" | "station" | "heatPump" | "powerBox" | "water" | "inverter" | "battery"
/** Element narysowany w kreatorze: betonowy podciąg, metalowa belka i słup albo taras. */
export interface PartSpec {
  id: string
  kind: "girder" | "beam" | "post" | "deck"
  /** Piętro, na którym jest narysowany. Taras na parterze to samo podłoże, bez wysokości i balustrady. */
  level: "ground" | "upper"
  over: Rect
  /** Kolejne narożniki tarasu, same proste kąty; bez wpisu prostokąt z `over`. */
  shape?: Point[]
  /** Dół i góra w cm od podłogi parteru. Bez wpisu: podciąg między piętrami, belka w połowie jego wysokości, słup od ziemi do podciągu, tarasu albo sufitu, a taras równo z podłogą piętra. */
  low?: number
  high?: number
  /** Bez wpisu podciąg jest z tynku, a belka i słup antracytowe. */
  look?: Skin
  color?: string
  /** Ile takich samych obok siebie i co ile cm. */
  count?: number
  step?: number
  /** Kierunek belki, gdy nie wynika z obrysu, albo rzędu słupów. */
  along?: "x" | "z"
  /** Posadzka tarasu; bez wpisu płyty. */
  floor?: "paving" | "deck"
  /** Balustrada na wolnych bokach tarasu; bez wpisu szklana. */
  rail?: "glass" | "bars" | "none"
}
/** Dach płaski albo daszek: płyta od `base` do `top`, z attyką wysoką na `parapet`. */
export interface FlatSpec { over: Rect; base: number; top: number; parapet?: number; /** Wierzch; bez wpisu żwir, gdy jest attyka, a blacha na daszku. */ cover?: "gravel" | "metal"; color?: string }

/** Schody: kolejne biegi od dołu. `up` = w którą stronę się wchodzi. Spocznik to bieg z jednym stopniem. */
export interface FlightSpec {
  over: Rect
  up: "x+" | "x-" | "z+" | "z-"
  steps: number
  /** Stopień o innym kształcie, np. zabiegowy na zakręcie: narożniki po kolei. Tylko gdy `steps` to 1. */
  outline?: Point[]
  /** O ile stopnica wystaje w stronę: lewą, prawą, ogrodu i ulicy. Bez wpisu 3 cm z przodu. */
  lip?: readonly [number, number, number, number]
  /** Schody kręcone wpisane w `over`; `up` wskazuje, z której strony się na nie wchodzi. */
  spiral?: boolean
  /** Kręcone w przeciwną stronę. */
  ccw?: boolean
}
export interface StairsSpec {
  flights: FlightSpec[]
  /** Otwór w stropie. */
  void: Rect
  /** Pokój na piętrze, do którego należy otwór. */
  room: string
  railings?: Rect[]
  /** Cokół na ścianie wzdłuż z, idący razem ze stopniami: lico ściany i obrys [z, wysokość]. */
  skirting?: { x: number; outline: (readonly [z: number, h: number])[] }
}

/** Przedmiot z biblioteki postawiony w domu albo na działce (wtedy `room` jest pusty). `id` jest stałe, bo przypina się do niego encje. `at` = środek tylnej krawędzi (przy ścianie), a dla stojących swobodnie środek. `turn` = dokąd patrzy przód: 0 ulica, 90 prawo, 180 ogród, 270 lewo. */
export interface PlacedItem {
  id: string
  item: string
  room: string
  at: Point
  turn?: 0 | 90 | 180 | 270
  /** Własna nazwa; bez niej ta z biblioteki. */
  name?: string
  /** Encje Home Assistanta: przedmiot, który je ma, jest klikalny i otwiera panel. */
  entities?: string[]
}

/**
 * Przycisk: samodzielny przycisk jednej encji. Kliknięcie działa od razu: przełącza, rusza bramę, otwiera obraz z kamery.
 * `at` = miejsce na planie i wysokość nad podłogą [x, h, z]. Poza pokojami stoi na zewnątrz.
 */
export interface ButtonSpec {
  id: string
  level: "ground" | "upper"
  at: Triple
  entity?: string
  name?: string
  /** Bez wpisu ikona wynika z encji. */
  icon?: ItemIcon
  /** Brama wjazdowa, furtka albo domofon: ich encje są w `entities`. */
  does?: "gate" | "wicket" | "doorbell"
  /** Co wybrał użytkownik w kreatorze. Bez wpisu wynika z encji. */
  kind?: "camera" | "garage" | "sensor" | "other"
  /** Lampa: jej miejsce w pokoju [x, z] albo lampy na zewnątrz, które zapala. */
  lamp?: Point | YardZone
  /** Sama lampa, bez przycisku w karcie. */
  hidden?: boolean
}

type Ids = string[] | string
/** Encje z Home Assistanta, które nie mają własnego przycisku ani przedmiotu. Ustawia je kreator. */
export interface HouseEntities {
  pv_power?: string
  load_power?: string
  grid_power?: string
  battery_power?: string
  battery_soc?: string
  /** Domyślnie plus = pobór z sieci. */
  invert_grid?: boolean
  /** Domyślnie plus = bateria oddaje prąd. */
  invert_battery?: boolean
  car_power?: string
  car_plugged?: string
  heat_pump_power?: string
  /** Odszranianie: binary_sensor albo czujnik tekstowy. */
  heat_pump_defrost?: string
  /** Licznik wody, który tylko rośnie: m³ albo litry. */
  water_meter?: string
  /** Szambo: zapełnienie w procentach. */
  septic_level?: string
  weather?: string
  /** Czujniki stacji pogodowej, ważniejsze niż wiatr z `weather`. Kierunek = skąd wieje: stopnie albo N, NNE… */
  wind_speed?: string
  wind_bearing?: string
  /** Według pokoi: termometr, termostat (`climate`) albo oba. `na_dworze`: według niego topnieje śnieg, a bez niego według `weather`. */
  temperatures?: Record<string, Ids>
  /** Urządzenia i czujniki w panelu pokoju. */
  rooms?: Record<string, Ids>
  /** Czujniki obecności i ruchu według pokoi; wystarczy, że jeden kogoś widzi. */
  presence?: Record<string, Ids>
  /** Czujniki otwarcia według drzwi. */
  doors?: Record<string, string>
  /** Brama garażowa: cover, switch, input_boolean albo sam czujnik otwarcia. */
  garage_door?: string
  /** Brama na końcu podjazdu: czujnik otwarcia albo cover, switch, input_boolean. */
  driveway_gate?: string
  /** Czym się ją otwiera, gdy `driveway_gate` to sam czujnik. */
  driveway_gate_control?: string
  /** Furtka: czujnik otwarcia i to, czym się ją otwiera. */
  wicket?: string
  wicket_control?: string
  /** Domofon: obraz i to, co zgłasza dzwonek. */
  doorbell_camera?: string
  doorbell_ring?: string
  /** Lampki na choince: sama choinka stoi, gdy włączone są ozdoby (`festive`). */
  christmas_tree?: string
  festive?: boolean
  /** Co jeszcze widać na karcie: licznik klatek i panel „Warunki”. */
  show_fps?: boolean
  show_conditions?: boolean
  /** Wydarzenia na dziś i jutro oraz wywóz śmieci, gdy w nazwie jest frakcja. */
  calendars?: Ids
  waste_bio?: string
  waste_zmieszane?: string
  waste_papier?: string
  waste_plastik?: string
  waste_szklo?: string
  /** Kto jest w domu i które auta stoją. */
  /** `id` osoby = po czym widać, że jest w domu, `<id>_battery` = bateria jej telefonu, `car_1` i `car_2` = auta. Imię jest w `people`, a `<id>_name` zostało po starszych plikach. */
  household?: Partial<Record<string, string>>
}

/** Panele: na połaci (`side` = strona, w którą opada) albo na stelażu płaskiego dachu (`flat` = jego numer od zera). */
export type SolarSpec =
  | { side: "left" | "right" | "front" | "back"; columns: number; rows: number; /** Początek pierwszej kolumny wzdłuż kalenicy. */ from: number; /** Odstęp od kalenicy. */ ridge: number; /** Puste miejsca, np. przy kominie: [kolumna, rząd] od zera. */ skip?: [number, number][] }
  | { flat: number; at: Point; columns: number; rows: number }

export type YardZone = "przed_domem" | "lampki_ogrodowe" | "taras"
export interface CameraSpec { id: string; name: string; label: string; at: readonly [x: number, h: number, z: number]; /** Na co patrzy; bez tego 360°. */ look?: Point; button: readonly [x: number, h: number, z: number] }

/** Domownik: część sceny, a nie przedmiot. */
export interface PersonSpec {
  id: string
  name?: string
  /** W latach: od niego zależy wzrost, a od 16 lat osoba robi prace wokół domu. */
  age: number
  figure: "broad" | "slim"
  skin: string
  hair: string
  style: "short" | "long" | "bald"
  beard?: boolean
  backpack?: boolean
  /** Bez wpisu ubranie zależy od pory roku. */
  top?: string
  pants?: string
  /** Awatar na karcie: obrazek jako `data:`. Bez wpisu rysuje się z wyglądu osoby. */
  face?: string
}

export interface House {
  /** Starsze pliki przerabia `upgrade.ts`. */
  version: 2
  name: string
  /** Numer na ścianie i jego środek. */
  number?: { text: string; at: readonly [x: number, h: number] }
  /** Domownicy. Bez wpisu dwoje dorosłych i dziecko; pusta lista = nikogo. */
  people?: PersonSpec[]
  /** Wysokości nad podłogą parteru. */
  heights: {
    terrain: number
    garage?: number
    ceiling: number
    /** Podłoga piętra; bez piętra pomiń. */
    upper?: number
    upperCeiling?: number
    door?: number
    /** Jak wysoko nad podłogą piętra ścina je rzut z góry. Bez wpisu 125 cm albo niżej, gdy skos zaczyna się nisko. */
    upperCut?: number
  }
  levels: LevelSpec[]
  stairs?: StairsSpec
  roof?: RoofSpec
  flats?: FlatSpec[]
  roofs?: RoofArea[]
  details?: DetailSpec[]
  parts?: PartSpec[]
  chimney?: { over: Rect; top: number }
  items?: PlacedItem[]
  buttons?: ButtonSpec[]
  /** Bez wpisu encje bierze się ze starych ustawień karty (`adopt.ts`). */
  entities?: HouseEntities
  /** Przedmioty użyte w domu: dokłada je kreator w pliku dla Home Assistanta. */
  library?: Record<string, Item>
  solar?: SolarSpec[]
  panels?: PanelField[]
  kitchen?: KitchenSpec[]
  /** Urządzenia dodane przez użytkownika. Starszy plik nie ma tej listy i wtedy stoją wszystkie. */
  devices?: DeviceId[]
  /** Choinka na święta. */
  tree?: { room: string; at: Point }
  outside: {
    /** Taras i podest przy wejściu. */
    patio: Rect[]
    step?: Rect
    /** Podjazd: od `z0` zawsze aż do ulicy, tam stoi brama. Bez wpisu jest po lewej stronie, tam gdzie zawsze. */
    driveway?: Rect
    /** Ścieżka z prostokątów, które się stykają. Najbliższy ulicy dochodzi do niej i ma furtkę. Bez wpisu biegnie prosto od drzwi. */
    path?: Rect[]
    /** Z tej liczby losują się drzewa i krzewy, zawsze tak samo. Omijają dom, podjazd, ścieżkę i rzeczy na działce. */
    seed?: number
    /** Oczka w podsufitce daszków. */
    lights?: { zone: YardZone; at: Point }[]
    /** Gdzie stoją przyciski świateł. */
    buttons: Record<YardZone, readonly [x: number, h: number, z: number]>
    cameras?: CameraSpec[]
    /** Środek auta, szamba i stacji pogodowej [x, z]. Bez wpisu stoją tam, gdzie zawsze. */
    places?: Partial<Record<"suv" | "sedan" | "septic" | "station", Point>>
    /** Świąteczne sople: krawędź od ulicy [x od, x do, z, wysokość]. Bez wpisu wiszą na płaskich dachach. */
    icicles?: (readonly [number, number, number, number])[]
  }
  /** Miejsca urządzeń. Falownik i bateria stoją plecami do ściany od ogrodu. */
  equipment: {
    /** Pokój z falownikiem i baterią; bez wpisu garaż. */
    room?: string
    inverter: { wall: number; at: number; battery: number }
    wallbox: Point
    /** Na prawej ścianie domu: odległość od ogrodu. */
    powerBox: number
    heatPump: number
    /** Pokój, przy którym na rzucie jest przycisk pompy. */
    heatPumpRoom: string
    /** Na ścianie od ulicy. */
    water: Point
  }
}
