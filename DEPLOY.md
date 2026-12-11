# نشر موقع Dia SOS (ستاتيك — بدون build)

الموقع ملفات HTML/CSS/JS جاهزة، لا يحتاج Node ولا build. اجلب المجلد كما هو.

## الأسرع: Netlify Drop (دقيقتين، بدون أوامر)
1. افتح https://app.netlify.com/drop وسجّل دخول (مجاني).
2. اسحب مجلد `dia-sos-site` كاملاً إلى الصفحة.
3. تحصل على رابط HTTPS عام مثل https://xxxx.netlify.app — غيّر الاسم من Site settings → Change site name.

## Vercel
1. ارفع المجلد على GitHub (مستودع جديد).
2. https://vercel.com/new → Import → Framework: Other → Deploy (لا تغيّر شيئاً).

## دومين خاص لاحقاً
- Netlify: Domain management → Add custom domain.  Vercel: Settings → Domains.
- بعد الربط: بدّل `https://YOUR-DOMAIN.example/` في وسم `canonical` داخل index.html، وأضف في og:image رابطاً مطلقاً (مثلاً https://دومينك/assets/og-image.png).

## الموسيقى
ضع ملفاً **لديك حق استخدامه** باسم `assets/audio/theme.mp3`. بدونه يعمل مقطع بديل مولّد داخل المتصفح.
لتغيير الاسم/العنوان: أول ملف app.js (CONFIG).
