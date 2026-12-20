// ============================================================
// supabase-config.js  -  server ki settings
// ============================================================
// Yeh PUBLISHABLE key hai, browser mein rakhna theek hai.
// Secret key / service_role key yahan KABHI na likhein.

const SUPABASE_URL = "https://pprcceqzbpqnrnvkxmpo.supabase.co";
const SUPABASE_KEY = "sb_publishable_gnMbZkbk6fB29hkvDsRg4g_5yYQHc4s";

// Subscription khatam hone par customer ko yeh number dikhega. Apna number likhein.
const OWNER_CONTACT = "0319-9608782 (WhatsApp)";

// Internet ke baghair app kitne din chal sakti hai (phir ek baar internet se check zaroori)
const OFFLINE_GRACE_DAYS = 4;

// Free trial ke din. Sirf register screen ka text hai. Asli din supabase-setup.sql (handle_new_user) mein hain, dono barabar rakhein.
const TRIAL_DAYS = 2;
