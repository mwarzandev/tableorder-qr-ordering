# Demo script: restaurant owner ko 10 minute mein dikhana

**Tayyari (demo se 5 minute pehle)**
- Laptop par 2 tabs kholein: `/admin` (owner login) aur `/kitchen` (kitchen login).
- Agar server free plan par hai to API ka link ek dafa khol lein, taake wo "jaag" jaye.
- Owner ke phone se QR scan karwana hai. `Tables & QR` se table 1 ka QR print ya screen par dikha dein.

---

## 1. Masla poochein (1 minute)
Pehle sawal karein, system baad mein dikhayein:
- "Rush ke waqt kitchen mein ghalat order kitni dafa jata hai?"
- "Din ke aakhir mein cash poora milta hai?"
- "Chicken ya koi cheez service ke beech khatam hui hai kabhi?"
- "Purane customers wapas aate hain? Un se raabta kaise karte hain?"

Jo jawab aaye, demo mein usi hisse par zyada waqt dein.

## 2. Order bina ghalti ke (3 minute)
1. Owner ke phone se QR scan karwayein. Menu khulega. **اردو** button daba kar Urdu menu dikhayein.
2. Owner khud "Chicken Karahi" add karein. Half/Full aur mirch ka option aayega, aur price khud badlegi.
3. Promo `WELCOME10` lagwayein aur order dein.
4. Laptop ki taraf ishara karein: **order aawaz ke saath kitchen screen par aa gaya**, size aur note ke saath. 🖨 button se parchi bhi nikal sakti hai.
5. Kitchen tab par "Start cooking" dabayein. Owner ke phone par status khud badal jayega.

> Pitch: "Na parchi, na shor, na ghalat dish. Waiter ka waqt bhi bacha."

## 3. Paisa aur chori ka hisaab (2 minute)
1. **Orders & bills** mein ek order par Discount dein.
2. **Audit log** kholein: "Dekhiye, kis ne kab kitna discount diya, sab likha hai."
3. **Day closing** kholein: "System batata hai drawer mein kitna cash hona chahiye. Kam ho to foran pata chalega."

> Pitch: "Aap ghar par hon tab bhi har rupay ka hisaab aap ke phone par hai."

## 4. Stock khatam nahi hoga (1 minute)
1. **Dashboard → Smart insights**: "Chicken lasts about 1 more day".
2. **Inventory**: har order ke saath stock khud kam hota hai. Khatam ho to dish guests ko "Sold out" dikhti hai.

> Pitch: "Friday ki raat chicken khatam hone ka masla khatam."

## 5. Customer wapas laana (2 minute)
1. **Customers**: kaun kitni dafa aaya, kitna kharch kiya, kitne points hain.
2. "Not seen in 30 days" filter lagayein, phir **Send offer**. WhatsApp par message tayyar milega.
3. **Feedback**: kharab rating pehle aap ke paas aati hai. Achhi rating wale customer ko Google review ka button milta hai.

> Pitch: "Ye system sirf bill nahi banata, aap ki sale barhata hai."

## 6. Online order, apna (1 minute)
`/order` kholein: takeaway ya delivery, area ke hisaab se fee, aur JazzCash, Easypaisa ya card se payment.

> Pitch: "Delivery apps ko har order par commission dene ke bajaye apne customers apne system se."

## 7. Band karna
- "Kaunsa masla aap ke liye sab se bara hai?" Us feature ko dobara dikhayein.
- Agla qadam tay karein: menu ki tasveerein aur list lein, ek hafte ka free trial dein, ya setup ki qeemat batayein.

---

### Aam sawal aur jawab
- **Internet chala gaya to?** Screen "Reconnecting" dikhati hai aur internet wapas aate hi khud jud jati hai. Orders server par save rehte hain.
- **Printer chalega?** Haan. Koi bhi 80 mm thermal printer jo computer par install ho. Chrome ko `--kiosk-printing` ke saath chalayein to parchi bina dialog ke khud nikalti hai.
- **FBR?** Bill par NTN/STRN, invoice number aur din ki closing mojood hain. FBR/PRA/SRB se real-time connection ke liye restaurant ki registration aur un ki integration keys chahiye, jo setup ke waqt jodi jati hain.
- **Staff chhed-chhaad kar sakta hai?** Har role ki alag permission hai. Discount aur refund sirf owner de sakta hai, aur sab audit log mein likha jata hai.
