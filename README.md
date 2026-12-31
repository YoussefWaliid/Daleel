# دليل — مسلسلات عربية ومصرية وتقييماتها

موقع ويب ثابت (Static Site) سريع وعصري مبني بـ **HTML / CSS / Vanilla JavaScript** لاستعراض المسلسلات العربية والمصرية وتقييماتها، جاهز للاستضافة مجاناً على **GitHub Pages**.

## هيكل المشروع
- `index.html`: الواجهة الرئيسية ونوافذ التفاصيل وإعدادات TMDB.
- `style.css`: التصميم العصري بوضع ليلي مريح للعين واتجاه عربي (RTL).
- `app.js`: البحث الفوري، الفلترة، الترتيب، نافذة التفاصيل، والتكامل الاختياري مع TMDB API.
- `data.json`: قاعدة البيانات المحلية (يحتوي مبدئياً على 12 مسلسلاً عربياً ومصرياً كنموذج أولي).
- `scripts/fetch_elcinema.py`: سكربت Python لسحب المسلسلات وتقييماتها من سينما كوم وتحديث `data.json`.
- `.github/workflows/update-data.yml`: Workflow في GitHub Actions لتشغيل السكربت تلقائياً يومياً أو يدوياً.

---

## 1. تفعيل GitHub Pages
1. ادخل إلى مستودع **Daleel** على GitHub.
2. انتقل إلى **Settings** ← **Pages**.
3. تحت **Build and deployment** اختر:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` والمجلد `/ (root)`
4. اضغط **Save**، وانتظر دقيقة ليظهر رابط الموقع.

## 2. تفعيل صلاحيات GitHub Actions (`Read and write permissions`)
حتى يتمكن ملف `.github/workflows/update-data.yml` من تحديث `data.json` ورفعه للمستودع تلقائياً:
1. ادخل إلى **Settings** ← **Actions** ← **General**.
2. انزل إلى قسم **Workflow permissions**.
3. اختر **Read and write permissions**.
4. اضغط **Save**.
5. لتجربة السكربت يدوياً، افتح تبويب **Actions** ← اختر **Update Series Data from ElCinema** ← اضغط **Run workflow**.

## 3. الحصول على TMDB API Key وإضافته (اختياري)
1. أنشئ حساباً مجانياً على [themoviedb.org](https://www.themoviedb.org/signup).
2. افتح **Settings** ← **API** ← أنشئ مفتاح **Developer API Key (v3)**.
3. داخل موقع **دليل**، اضغط على زر **إعدادات TMDB** أعلى الصفحة.
4. فعّل خيار **تفعيل الدمج مع TMDB**، ألصق المفتاح، اختر اللغة (`ar-EG` أو `ar-SA`)، ثم اضغط **حفظ وتحديث العرض**.

> يُحفظ مفتاح TMDB محلياً داخل `localStorage` في متصفحك فقط ولا يُرفع إلى المستودع.
