// ============================================================
// config.js  -  har business ki alag settings aur features
// Naya business add karna ho to yahan ek aur block bana dein.
// ============================================================

const BUSINESS_TYPES = {
  // ---------------------------------------------------------
  restaurant: {
    label: "Restaurant",
    icon: "🍽️",
    itemsTab: "Menu",
    serviceCharge: true,   // service charge % settings mein aayega
    trackStock: false,
    paidHint: "Khali = poora paid",
    extraFields: [
      { key: "orderType", label: "Order type", type: "select", options: ["Dine-in", "Takeaway", "Delivery"] },
      { key: "table", label: "Table no.", type: "text" },
      { key: "waiter", label: "Waiter", type: "text" }
    ],
    sampleItems: [
      { name: "Zinger Burger", price: 450, category: "Burgers" },
      { name: "Chicken Burger", price: 350, category: "Burgers" },
      { name: "Fries", price: 200, category: "Snacks" },
      { name: "Chicken Biryani", price: 350, category: "Rice" },
      { name: "Chicken Karahi (Half)", price: 1200, category: "Karahi" },
      { name: "Seekh Kabab (2 pcs)", price: 300, category: "BBQ" },
      { name: "Naan", price: 25, category: "Roti" },
      { name: "Roti", price: 15, category: "Roti" },
      { name: "Raita", price: 60, category: "Sides" },
      { name: "Cold Drink", price: 80, category: "Drinks" },
      { name: "Mineral Water", price: 60, category: "Drinks" },
      { name: "Chai", price: 80, category: "Drinks" }
    ]
  },

  // ---------------------------------------------------------
  mobile: {
    label: "Mobile Repair",
    icon: "📱",
    itemsTab: "Services",
    serviceCharge: false,
    trackStock: false,
    paidHint: "Advance likhein, khali = poora paid",
    extraFields: [
      { key: "model", label: "Mobile model", type: "text" },
      { key: "imei", label: "IMEI", type: "text" },
      { key: "problem", label: "Masla (problem)", type: "text" },
      { key: "warranty", label: "Warranty (din)", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Received", "In Repair", "Ready", "Delivered"] }
    ],
    sampleItems: [
      { name: "Screen Replacement", price: 3500, category: "Repair" },
      { name: "Battery Replacement", price: 1500, category: "Repair" },
      { name: "Charging Port", price: 1200, category: "Repair" },
      { name: "Software / Flash", price: 800, category: "Repair" },
      { name: "Back Glass", price: 1000, category: "Repair" },
      { name: "Speaker / Mic", price: 700, category: "Repair" },
      { name: "Water Damage Cleaning", price: 1000, category: "Repair" },
      { name: "Tempered Glass", price: 300, category: "Accessories" },
      { name: "Charger", price: 600, category: "Accessories" },
      { name: "Data Cable", price: 250, category: "Accessories" }
    ]
  },

  // ---------------------------------------------------------
  pharmacy: {
    label: "Pharmacy",
    icon: "💊",
    itemsTab: "Medicines",
    serviceCharge: false,
    trackStock: true,      // batch, expiry, stock fields
    paidHint: "Khali = poora paid",
    extraFields: [
      { key: "doctor", label: "Doctor ka naam", type: "text" }
    ],
    sampleItems: [
      { name: "Paracetamol (strip)", price: 40, category: "Tablets" },
      { name: "Ibuprofen (strip)", price: 60, category: "Tablets" },
      { name: "Cough Syrup", price: 220, category: "Syrups" },
      { name: "ORS Sachet", price: 35, category: "Others" },
      { name: "Multivitamin (strip)", price: 150, category: "Tablets" },
      { name: "Bandage", price: 50, category: "First Aid" },
      { name: "Face Mask", price: 20, category: "First Aid" },
      { name: "Thermometer", price: 450, category: "Devices" }
    ]
  }
};
// Note: sample items ki prices sirf misal hain. Dukaandaar apni prices set kare.
