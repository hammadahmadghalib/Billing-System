# Dukaan Bill

Restaurant, Mobile Repair aur Pharmacy ke liye billing web app.
Dukaandaar phone number + password se login karta hai, bills cloud (Supabase) par bhi save hote hain,
aur aap `admin.html` se sab dukaanein aur subscriptions sambhalte hain.

## Pehli baar setup (sirf ek baar, 10 minute)

1. **Admin user banayen:** Supabase dashboard > Authentication > Users > Add user > Create new user.
   Email `hammad463905@gmail.com`, apna mazboot password, "Auto Confirm User" ON.
2. **Email confirm band karein:** Authentication > Sign In / Providers > Email > "Confirm email" OFF.
   (Dukaandaar ke paas email nahi hoti, app phone se andar ka email banati hai, is liye confirm band hona zaroori hai.)
3. **SQL chalayen:** SQL Editor > New query. `supabase-setup.sql` ka poora text paste karein > Run.
   Neeche result mein `admin_count = 1` aana chahiye. 0 aaye to step 1 dobara dekhein, phir SQL dobara Run karein.
4. **`supabase-config.js`** kholen aur `OWNER_CONTACT` mein apna WhatsApp number likhein.
5. **Chala kar dekhein:** VS Code mein Live Server se `index.html` kholen, naya account banayein, bill banayein.
   Phir `admin.html` kholen, admin email/password se login karein.
6. **Admin ka 2-step login (pehli baar):** password ke baad QR code aayega. Google Authenticator / Microsoft Authenticator
   se scan karein aur 6 digit code daalein. Aglay logins par password + yeh code lagta hai. QR ki secret key kahin mehfooz likh lein.
   Phone kho jaye aur code na mile to Supabase SQL Editor mein yeh chalayen, phir login karke dobara set karein:
   `update public.app_settings set require_admin_mfa = false;`
   (Authentication > Sign In / Providers > MFA mein TOTP ON hona chahiye.)
7. **Supabase hifazat (dashboard):** Authentication > Sign In / Providers > Email mein minimum password length 8 karein,
   aur agar mojood ho to CAPTCHA aur leaked-password protection ON karein (jhoote naye accounts rokne ke liye).
   "Confirm email" OFF hi rahe.

## Rozana ka kaam
- **Naya customer:** khud register karta hai, sirf 2 din free trial (is ke baad subscription zaroori).
- **Payment mili:** `admin.html` > dukaan ke saamne **Renew** > din (30) aur raqam (1500) > Renew karein.
  Customer ki app "Dobara check karein" dabane par ya khud kuch minute (zyada se zyada ~5 min) mein unlock ho jati hai. Jaldi chahiye to "Dobara check karein" dabayein. Koi code bhejne ki zaroorat nahi.
- **Block/Unblock:** isi page par.
- **Traffic control:** `admin.html` > **🚦 Traffic** tab. Yahan live dikhta hai kitni dukaanein abhi active hain, kitne bills upload ho rahe hain, aur database kitna bhara hai (free plan 500 MB).
  - **Maintenance mode:** on karne par sab dukaanon ka cloud upload ruk jata hai. Dukaandaar offline bills banate rehte hain, aur maintenance khatam hone par bills khud upload ho jate hain.
  - **Sync waqfa (30 se 600 second):** server par load barh jaye to 300-600 kar dein, dukaanein dheere sync karengi.
  - **Max writes/dukaan/minute:** koi ek dukaan server par bohat zyada bojh na dal sake. 1200 theek hai.
- **Password bhool gaya:** abhi iska tareeqa nahi bana. Login ke liye andar ka email asli nahi hota (`p03XXXXXXXXX@gmail.com`), is liye "password reset" email kisi tak nahi pahunchti. Is ke liye agla qadam ek admin-side reset button hai.

## Dukaandaar ke liye
- **Settings > Mera account:** login phone, dukaan, register ki tareekh, subscription, **password badalna** (purana password zaroori), aur **Logout**.
- Logout se pehle app baqi bills upload karne ki koshish karti hai. Data phone mein mehfooz rehta hai.

## Traffic control kaise kaam karta hai
- App har sync ke darmiyan kam az kam 5 second ruk-ti hai, bills 25-25 ke batches mein bhejti hai, aur tab chhupa ho to auto-sync nahi karti.
- Galti (server ya internet) par intezar barhta jata hai: 30 second, 1, 2, 4, 8 aur phir 10 minute. Is se server par bhaag-daud nahi hoti.
- Har dukaan ka timer thora alag waqt par chalta hai, taake sab ek saath server par na ayen.
- Server (database) par bhi hadein hain: ek bill 200 KB se bara nahi, dukaan ki profile 3 MB se bari nahi, aur ek dukaan 1 minute mein admin ki limit se zyada bills nahi likh sakti.

## Files
| File | Kaam |
|---|---|
| index.html, style.css | Dukaandaar ka main page aur design |
| app.js | Saari screens aur logic |
| config.js | Teeno businesses ki fields aur sample items |
| storage.js | Phone mein data save/load (IndexedDB, bohat zyada bills ke liye bhi), backup file |
| cloud.js | Login, cloud sync, subscription check, traffic control |
| print.js | Receipt print, WhatsApp |
| supabase-config.js | Supabase URL, publishable key, aap ka number |
| supabase.js | Supabase ki library (badlein nahi) |
| supabase-setup.sql | Database ke tables aur security (ek baar chalani hai) |
| admin.html, admin.js | Aap ka admin page (password + 2-step code ke baghair kuch nahi dikhata). Tabs: Dukaanein, Payments, Traffic, Activity (kaun sa admin kaam kab hua) |
| _headers | Netlify / Cloudflare Pages ke security headers (CSP waghera). Doosri hosting par yeh file ignore hoti hai, par page ke andar CSP phir bhi hai |
| sw.js, manifest.json, icon.svg | Offline aur "Add to Home screen" |

## Phone par chalana
Sab files free hosting par daal dein (Netlify, Cloudflare Pages ya GitHub Pages). Phone ke browser mein
"Add to Home screen" karein. Internet na ho to bills phir bhi ban jate hain, aur internet aane par khud upload ho jate hain.
Subscription ka server se check har 4 din mein kam az kam ek baar zaroori hai.

## Security
- `supabase-config.js` mein sirf **publishable key** hai, yeh browser mein rakhni theek hai.
  **Secret key / service_role key kahin na likhein.**
- Dukaandaar khud apni expiry ya status nahi badal sakta, yeh sirf admin ke functions se badalta hai (SQL mein check hai).
- Password kam az kam 8 haroof, us mein harf aur number dono. 5 galat koshish par 60 second ka lock.
- Admin ke liye 2-step (authenticator) zaroori hai, aur admin ke har kaam (renew, block, settings) ka record Activity tab mein hai jo mitaya nahi ja sakta.
- Content-Security-Policy: sirf apni files aur aap ka Supabase chal sakta hai, baqi scripts block.
- Admin sirf dukaan ki ginti aur sale dekhta hai, kisi dukaandaar ke bills seedha nahi dekh sakta.
- Admin ki email pehle dashboard mein bana kar rakhna zaroori hai (step 1), warna koi aur us email se register kar sakta hai.

## Hadood (abhi)
- Admin page 1000 dukaanon se zyada hone par naye tareeqe se load karwana hoga.
- Traffic control sirf apne app ke traffic ko sambhalta hai. Koi bahar se seedha Supabase API par hamla kare to uske liye Supabase ki apni hifazat (aur plan) hai.
- Supabase free plan: 500MB database. Hazaron bills ke liye kaafi hai.
- Password reset abhi nahi bana (upar dekhein).
- Jhoote phone number se koi naya trial le sakta hai (2 din). CAPTCHA (step 7) is ko mushkil banata hai.
- Naya deploy karne ke baad dukaandaar ko naya version agli dafa app kholne par nazar aata hai.
