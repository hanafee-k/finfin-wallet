# โครงสร้างระบบ "กระเป๋าตัง" (finfin-wallet)

## 1. ภาพรวม

เว็บแอป PWA สำหรับจดรายรับ-รายจ่ายและรายได้ขับ Grab ใช้บน iPhone ผ่านลิงก์ ติดตั้งลงหน้าจอหลักได้ ล็อกอินด้วย Gmail ข้อมูลซิงค์ข้ามอุปกรณ์ และพัฒนาบน Windows ทั้งหมด

---

## 2. Tech Stack

| ชั้น | เทคโนโลยี | หน้าที่ |
| :--- | :--- | :--- |
| Frontend | React + TypeScript + Vite | โครงหน้าเว็บ |
| Styling | Tailwind CSS | จัดหน้าตา |
| Routing | React Router | สลับหน้า |
| กราฟ | Recharts | กราฟวงกลม/แท่ง |
| วันที่ | date-fns | จัดการวันที่ เดือน ปี พ.ศ. |
| State | Zustand (หรือ React state ล้วน) | เก็บสถานะแอป |
| PWA | vite-plugin-pwa | ติดตั้งลงหน้าจอหลัก + ใช้ออฟไลน์ |
| ข้อมูลออฟไลน์ | IndexedDB ผ่าน Dexie | เก็บในเครื่องก่อนซิงค์ |
| Backend | Supabase (BaaS) | API สร้างให้อัตโนมัติ ไม่ต้องเขียนเซิร์ฟเวอร์เอง |
| Database | PostgreSQL (ใน Supabase) + Row Level Security | เก็บข้อมูล แยกตามผู้ใช้ |
| Auth | Supabase Auth + Google OAuth | ล็อกอินด้วย Gmail |
| Hosting | Vercel | เปิดผ่านลิงก์ HTTPS deploy อัตโนมัติ |
| Source control | Git + GitHub | เก็บโค้ด เชื่อมกับ Vercel |
| ทดสอบ | Vitest | ทดสอบสูตรคำนวณเงิน |

---

## 3. สถาปัตยกรรม

```text
iPhone (Safari / PWA ติดตั้งหน้าจอหลัก)
        │ HTTPS
        ▼
Vercel (โฮสต์ไฟล์เว็บ static)
        │
React App ──► IndexedDB (Dexie)  ◄── ใช้ออฟไลน์ / เขียนก่อน
        │
        │ sync เมื่อออนไลน์ (supabase-js)
        ▼
Supabase
 ├─ Auth (Google OAuth)
 ├─ PostgreSQL + RLS
 └─ REST API อัตโนมัติ
```

---

## 4. ฟีเจอร์ทั้งหมด แบ่งตามช่วง

### ช่วงที่ 1: แกนหลัก
- ล็อกอินด้วย Gmail / ออกจากระบบ
- จดรายรับ-รายจ่าย (จำนวนเงิน, หมวด, วันที่, โน้ต) แก้ไขและลบได้
- จดรายได้ Grab รายวัน: ค่ารอบ, ทิป, โบนัส, จำนวนเที่ยว, ชั่วโมง, ค่าน้ำมัน/ค่าใช้จ่าย
- สรุป Grab: สุทธิต่อวัน, ต่อชั่วโมง, ต่อเที่ยว, ทิปเฉลี่ย
- รายจ่ายรายเดือนแยกตามหมวด (กี่บาท กี่ %) พร้อมกราฟ และกดดูรายการย่อยได้
- สรุปรายเดือน: รายรับ, รายจ่าย, เงินเหลือ, เทียบเดือนก่อน
- จัดการหมวดหมู่ (เพิ่ม/แก้/ซ่อน) พร้อมหมวดเริ่มต้นให้ผู้ใช้ใหม่
- ซิงค์ข้ามอุปกรณ์ + ใช้ออฟไลน์
- ส่งออก/นำเข้าไฟล์สำรอง (JSON, CSV)

### ช่วงที่ 2: เพิ่มความสะดวก
- งบประมาณรายหมวด + เตือนเมื่อใช้ถึง 80%
- รายการประจำ (ค่าเน็ต ค่างวด)
- เป้าหมายรายได้ Grab รายวัน
- สรุป Grab: วันไหนในสัปดาห์ทำเงินดีสุด

### ช่วงที่ 3: ของเสริม
- บัญชี/กระเป๋า (เงินสด, ธนาคาร, e-wallet)
- เป้าหมายการออม + กองทุนซ่อมรถ
- ยอดรวมทั้งปี + ส่งออก Excel
- แจ้งเตือนตอนเย็น (iOS 16.4 ขึ้นไป และต้องติดตั้งลงหน้าจอหลักก่อน)

---

## 5. โครงสร้างฐานข้อมูล

ทุกตารางมี `user_id` (อ้างอิงผู้ใช้ที่ล็อกอิน), `updated_at` และ `deleted` (ลบแบบซ่อน เพื่อให้ซิงค์การลบได้) และเปิด RLS ทุกตาราง

- `categories`: `id`, `user_id`, `name`, `type` (`income`/`expense`), `color`, `is_archived`
- `transactions`: `id`, `user_id`, `category_id`, `type`, `amount`, `date`, `note`, `account_id` (ช่วงที่ 3)
- `grab_shifts`: `id`, `user_id`, `date`, `fare`, `tip`, `bonus`, `trips`, `hours`, `fuel_cost`, `other_cost`, `note`
- `budgets`: `id`, `user_id`, `category_id`, `month`, `limit_amount` (ช่วงที่ 2)
- `recurring`: `id`, `user_id`, `category_id`, `amount`, `day_of_month`, `active` (ช่วงที่ 2)
- `accounts`: `id`, `user_id`, `name`, `type`, `initial_balance` (ช่วงที่ 3)
- `goals`: `id`, `user_id`, `name`, `target_amount`, `saved_amount`, `deadline` (ช่วงที่ 3)

ตัวอย่างนโยบาย RLS (ใช้แบบเดียวกันทุกตาราง):

```sql
alter table transactions enable row level security;
create policy "own rows" on transactions
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());
```

### หลักการสำคัญ
- เก็บเงินเป็น `numeric(12,2)` ห้ามใช้ float
- `id` เป็น UUID ที่สร้างจากฝั่งเครื่อง เพื่อไม่ชนกันและกันข้อมูลซ้ำตอนซิงค์ออฟไลน์
- ใช้ `category_id` ไม่ใช่ชื่อหมวดเป็นข้อความ เปลี่ยนชื่อหมวดแล้วข้อมูลเก่าจะไม่แตกกลุ่ม
- ค่าใช้จ่ายขับ Grab ถูกนับเข้ารายจ่ายรวมตอนสรุป ไม่ต้องจดซ้ำใน `transactions`

---

## 6. โครงสร้างโฟลเดอร์โปรเจกต์

```text
wallet/
├─ public/              ไอคอน PWA
├─ src/
│  ├─ pages/            Add, Grab, Summary, Categories, Settings, Login
│  ├─ components/       ฟอร์ม, การ์ด, กราฟ, แถบนำทาง
│  ├─ db/               Dexie (IndexedDB) + ตัวซิงค์
│  ├─ lib/              supabase client, สูตรคำนวณสรุป, ฟอร์แมตเงิน/วันที่
│  ├─ store/            สถานะแอป
│  └─ main.tsx
├─ vercel.json          rewrite ทุกเส้นทางไป index.html
├─ vite.config.ts       ตั้งค่า PWA
└─ .env.local           คีย์ Supabase (ไม่ขึ้น GitHub)
```

---

## 7. ระบบล็อกอิน (Gmail)

- ตั้ง OAuth Client ใน Google Cloud Console แล้วนำ Client ID/Secret ไปใส่ที่ Supabase → Authentication → Providers → Google
- ตั้ง Site URL และ Redirect URLs ใน Supabase เป็นลิงก์ Vercel กับ `http://localhost:5173`
- ฝั่งเว็บเรียก `supabase.auth.signInWithOAuth({ provider: 'google' })`
- หน้า Settings มี: ออกจากระบบ, ลบบัญชีและข้อมูล
- **ความเสี่ยง**: การล็อกอินผ่านหน้า Google จากแอปที่ติดตั้งลงหน้าจอหลักของ iOS อาจเซสชันไม่กลับมาที่แอป ต้องทดสอบบน iPhone จริงตั้งแต่ช่วงแรก และเตรียม Magic Link ทางอีเมลเป็นทางสำรอง
- ถ้าใช้คนเดียว ควรจำกัดให้เฉพาะอีเมลของคุณเข้าได้

---

## 8. Deploy และการตั้งค่า

- push โค้ดขึ้น GitHub → Vercel Import Project → deploy อัตโนมัติทุกครั้งที่ push
- ตั้งตัวแปรใน Vercel → Settings → Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- ใช้เฉพาะ `anon key` ในหน้าเว็บ ห้ามใส่ `service_role key`
- แผนฟรีของ Vercel (Hobby) เหมาะกับงานส่วนตัวที่ไม่ใช่เชิงพาณิชย์ ควรเช็กเงื่อนไขล่าสุดก่อนใช้

---

## 9. ความปลอดภัยและคุณภาพ

- RLS ทุกตาราง และทดสอบด้วยบัญชี Gmail ที่สองว่ามองไม่เห็นข้อมูลของกัน
- ตรวจสอบข้อมูลที่กรอก (จำนวนเงินต้องมากกว่า 0, วันที่ถูกต้อง)
- แสดงสถานะซิงค์ ("ซิงค์แล้ว" / "รอซิงค์") และแจ้งเมื่อซิงค์ไม่สำเร็จ
- ทดสอบสูตรสรุปเงินด้วย Vitest เพราะผิดแล้วตัวเลขเงินผิดทันที
- แสดงผลแบบไทย: ปี พ.ศ., สกุลเงินบาท, เขตเวลา `Asia/Bangkok`

---

## 10. ลำดับการทำงาน

1. เตรียมเครื่อง: Node.js LTS, Git, VS Code, บัญชี GitHub/Vercel/Supabase/Google Cloud
2. สร้างโปรเจกต์ + ขึ้น Vercel วันแรก แล้วลองเปิดจาก iPhone
3. ทำหน้าหลัก 3 หน้า (จดบัญชี, Grab, สรุป) ด้วย IndexedDB ก่อน
4. ต่อ Supabase: ตาราง + RLS + Google Login + ซิงค์ และทดสอบล็อกอินบน iPhone จริง
5. ช่วงที่ 2 และ 3 ตามที่ใช้แล้วรู้สึกว่าขาดอะไร
