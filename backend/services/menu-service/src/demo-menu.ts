// Menu de démonstration d'un café tunisien, en français, arabe et anglais.
// Sert à tester l'app et à la montrer aux cafés.

type L = { fr: string; ar: string; en: string };
interface DemoProduct {
  name: L;
  description?: L;
  price: number;
  prepMinutes: number;
  station: "kitchen" | "bar";
  badges?: string[];
  options?: { name: L; minSelect: number; maxSelect: number; options: { name: L; priceDelta: number }[] }[];
}

const size = {
  name: { fr: "Taille", ar: "الحجم", en: "Size" },
  minSelect: 1,
  maxSelect: 1,
  options: [
    { name: { fr: "Normal", ar: "عادي", en: "Regular" }, priceDelta: 0 },
    { name: { fr: "Grand", ar: "كبير", en: "Large" }, priceDelta: 1 },
  ],
};

const toppings = {
  name: { fr: "Suppléments", ar: "إضافات", en: "Extras" },
  minSelect: 0,
  maxSelect: 2,
  options: [
    { name: { fr: "Amandes grillées", ar: "لوز محمّص", en: "Toasted almonds" }, priceDelta: 1 },
    { name: { fr: "Chantilly", ar: "كريمة شانتيي", en: "Whipped cream" }, priceDelta: 0.8 },
  ],
};

export const DEMO_MENU: { name: L; products: DemoProduct[] }[] = [
  {
    name: { fr: "Cafés", ar: "القهوة", en: "Coffee" },
    products: [
      { name: { fr: "Express", ar: "إكسبريس", en: "Espresso" }, price: 1.8, prepMinutes: 2, station: "bar" },
      { name: { fr: "Capucin", ar: "كابوسان", en: "Capucin" }, price: 2.2, prepMinutes: 3, station: "bar", options: [size] },
      {
        name: { fr: "Café crème", ar: "قهوة بالحليب", en: "Café crème" },
        price: 2.5,
        prepMinutes: 3,
        station: "bar",
        options: [size],
      },
      { name: { fr: "Café turc", ar: "قهوة عربي", en: "Turkish coffee" }, price: 2, prepMinutes: 4, station: "bar" },
    ],
  },
  {
    name: { fr: "Thés", ar: "الشاي", en: "Tea" },
    products: [
      { name: { fr: "Thé à la menthe", ar: "تاي بالنعناع", en: "Mint tea" }, price: 1.5, prepMinutes: 3, station: "bar" },
      {
        name: { fr: "Thé aux pignons", ar: "تاي بالبوفريوة", en: "Pine nut tea" },
        description: { fr: "Thé vert à la menthe, pignons de pin", ar: "تاي أخضر بالنعناع والبوفريوة", en: "Green mint tea with pine nuts" },
        price: 4.5,
        prepMinutes: 4,
        station: "bar",
      },
    ],
  },
  {
    name: { fr: "Jus et smoothies", ar: "عصائر", en: "Juices & smoothies" },
    products: [
      { name: { fr: "Citronnade", ar: "سيتروناد", en: "Lemonade" }, price: 3.5, prepMinutes: 3, station: "bar" },
      { name: { fr: "Jus d'orange pressé", ar: "عصير برتقال", en: "Fresh orange juice" }, price: 4.5, prepMinutes: 4, station: "bar" },
      {
        name: { fr: "Smoothie fraise-banane", ar: "سموذي فراولة وموز", en: "Strawberry-banana smoothie" },
        price: 6.5,
        prepMinutes: 5,
        station: "bar",
        badges: ["new"],
      },
    ],
  },
  {
    name: { fr: "Crêpes et douceurs", ar: "كريب وحلويات", en: "Crêpes & sweets" },
    products: [
      {
        name: { fr: "Crêpe Nutella banane", ar: "كريب نوتيلا وموز", en: "Nutella banana crêpe" },
        price: 7,
        prepMinutes: 8,
        station: "kitchen",
        badges: ["dish_of_day"],
        options: [toppings],
      },
      { name: { fr: "Crêpe chocolat", ar: "كريب شكولاطة", en: "Chocolate crêpe" }, price: 5.5, prepMinutes: 7, station: "kitchen", options: [toppings] },
      { name: { fr: "Bambalouni", ar: "بمبالوني", en: "Bambalouni (Tunisian doughnut)" }, price: 1.5, prepMinutes: 5, station: "kitchen" },
    ],
  },
  {
    name: { fr: "Salé", ar: "مالح", en: "Savoury" },
    products: [
      {
        name: { fr: "Chapati thon fromage", ar: "شباتي تن وفرماج", en: "Tuna cheese chapati" },
        price: 5,
        prepMinutes: 8,
        station: "kitchen",
      },
      {
        name: { fr: "Ojja merguez", ar: "عجة مرقاز", en: "Merguez ojja" },
        description: { fr: "Œufs, sauce tomate et harissa, merguez", ar: "عظم، صلصة طماطم وهريسة، مرقاز", en: "Eggs, tomato-harissa sauce, merguez" },
        price: 9.5,
        prepMinutes: 12,
        station: "kitchen",
        badges: ["spicy"],
      },
      {
        name: { fr: "Salade méchouia", ar: "سلاطة مشوية", en: "Mechouia salad" },
        price: 6,
        prepMinutes: 6,
        station: "kitchen",
        badges: ["vegetarian"],
      },
    ],
  },
];
