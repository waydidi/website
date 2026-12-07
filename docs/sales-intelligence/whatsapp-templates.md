# Meta WhatsApp Approved Templates (Starter Pack)

Submit these 5 templates in **Meta WhatsApp Manager → Message templates** for `+66 63 206 4884`.
Keep `WHATSAPP_TEMPLATES_ENABLED=0` in Cloudflare Workers until all Utility templates below show **Approved** status, then flip `WHATSAPP_TEMPLATES_ENABLED=1` to activate automatic booking/driver/out-of-window quote alerts.

> **Important Meta 2026 Compliance Rules**
> - Never mix promotional language into `UTILITY` templates (Meta will recategorize or reject them).
> - `waydidi_quote_followup` MUST be submitted under `MARKETING` and MUST include the Quick Reply opt-out button below. Our backend treats `"Stop promotions"` / `"หยุดรับโปรโมชัน"` and `STOP` / `หยุด` as immediate, non-overridable opt-outs for marketing templates.

---

## 1. `waydidi_booking_confirmed`
- **Category:** `UTILITY`
- **Languages:** `en`, `th`
- **Variables:**
  - `{{1}}` = `booking_ref` (e.g. `WD-482910`)
  - `{{2}}` = `route` (e.g. `Suvarnabhumi Airport (BKK) to Hilton Pattaya`)
  - `{{3}}` = `pickup_datetime` (e.g. `15 Dec 2026 at 14:30`)
  - `{{4}}` = `vehicle` (e.g. `Comfort SUV`)

**English (`en`) body:**
```text
Your Waydidi transfer {{1}} is confirmed.
Route: {{2}}
Pickup: {{3}}
Vehicle: {{4}}
We will share your driver details before pickup. Reply here anytime if your plans change.
```

**Thai (`th`) body:**
```text
ยืนยันการจองรถ Waydidi หมายเลข {{1}} เรียบร้อยแล้วค่ะ
เส้นทาง: {{2}}
วันและเวลารับ: {{3}}
ประเภทรถ: {{4}}
ทีมงานจะส่งข้อมูลคนขับให้ก่อนเวลานัดรับ สามารถตอบกลับแชทนี้ได้ทุกเมื่อค่ะ
```

---

## 2. `waydidi_driver_assigned`
- **Category:** `UTILITY`
- **Languages:** `en`, `th`
- **Variables:**
  - `{{1}}` = `booking_ref` (e.g. `WD-482910`)
  - `{{2}}` = `driver_name` (e.g. `Somchai Jaidee`)
  - `{{3}}` = `car_model_plate` (e.g. `Toyota Fortuner (1กข 4829)`)
  - `{{4}}` = `meeting_info` (e.g. `Gate 3 arrivals with Waydidi name sign`)

**English (`en`) body:**
```text
Driver assigned for booking {{1}}.
Driver: {{2}}
Vehicle: {{3}}
Meeting point: {{4}}
Safe travels with Waydidi. Reply here if you need any help.
```

**Thai (`th`) body:**
```text
แจ้งข้อมูลคนขับสำหรับการจอง {{1}} ค่ะ
คนขับ: {{2}}
รถและทะเบียน: {{3}}
จุดนัดพบ: {{4}}
ขอให้เดินทางโดยสวัสดิภาพกับ Waydidi หากต้องการความช่วยเหลือตอบกลับแชทนี้ได้เลยค่ะ
```

---

## 3. `waydidi_quote_ready`
- **Category:** `UTILITY`
- **Languages:** `en`, `th`
- **Variables:**
  - `{{1}}` = `route` (e.g. `BKK Airport to Pattaya`)
  - `{{2}}` = `price_thb` (e.g. `1,800`)
  - `{{3}}` = `quote_url` (e.g. `https://waydidi.com/quote/abc123...`)

**English (`en`) body:**
```text
Your requested Waydidi quote is ready.
Trip: {{1}}
Fixed price: THB {{2}} (per private car)
View and confirm here: {{3}}
```

**Thai (`th`) body:**
```text
ใบเสนอราคาที่คุณสอบถามกับ Waydidi พร้อมแล้วค่ะ
เส้นทาง: {{1}}
ราคาเหมาจ่ายต่อคัน: {{2}} บาท
ตรวจสอบและยืนยันการจองได้ที่ลิงก์นี้: {{3}}
```

---

## 4. `waydidi_support_reopen`
- **Category:** `UTILITY`
- **Languages:** `en`, `th`
- **Variables:**
  - `{{1}}` = `customer_name` (e.g. `Alex`)
  - `{{2}}` = `topic_summary` (e.g. `your Phuket airport pickup inquiry`)

**English (`en`) body:**
```text
Hi {{1}}, this is the Waydidi support team following up on {{2}}. Please reply to this message whenever you are ready to continue.
```

**Thai (`th`) body:**
```text
สวัสดีค่ะคุณ {{1}} ทีมงาน Waydidi ขอติดตามเรื่อง {{2}} ค่ะ สามารถตอบกลับข้อความนี้ได้ทุกเมื่อที่สะดวกค่ะ
```

---

## 5. `waydidi_quote_followup`
- **Category:** `MARKETING`
- **Languages:** `en`, `th`
- **Quick Reply Opt-Out Button (Required):**
  - `en`: Button text `Stop promotions`
  - `th`: Button text `หยุดรับโปรโมชัน`
- **Variables:**
  - `{{1}}` = `customer_name` (e.g. `Alex`)
  - `{{2}}` = `route` (e.g. `BKK Airport to Pattaya`)
  - `{{3}}` = `quote_url` (e.g. `https://waydidi.com/quote/abc123...`)

**English (`en`) body:**
```text
Hi {{1}}, your private car quote for {{2}} with Waydidi is still available. Book online in one tap here: {{3}}
```

**Thai (`th`) body:**
```text
สวัสดีค่ะคุณ {{1}} ใบเสนอราคารถส่วนตัวเส้นทาง {{2}} จาก Waydidi ยังสามารถจองได้อยู่นะคะ กดจองออนไลน์ได้ที่นี่เลยค่ะ: {{3}}
```
