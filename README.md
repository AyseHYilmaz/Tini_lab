# Tını Lab — Web v1.1

Türkçe metinden konuşma üretimi, kişisel Gemini API anahtarı, hazır ve özel ses profilleri, yaş/ton/hız/stabilite ayarları, toplu dosya işleme ve WAV/MP3 dışa aktarımı. Bu sürüm iş bilgisayarına Node.js kurmayı gerektirmeyen Cloudflare Workers web dağıtımı için hazırlanmıştır.

## Ücret politikası

- Site sahibi herhangi bir Gemini API anahtarı, Google Cloud projesi, servis hesabı veya ortak kredi tanımlamaz. Her kullanıcı kendi Google AI Studio API anahtarıyla işlem yapar; Google'ın sunduğu model erişimi, ücretsiz kota ve varsa ücretler bu anahtarın bağlı olduğu projeye aittir.
- Cloudflare Workers **Free** planında kalın; ücretli Workers planı, ücretli eklenti, alan adı ya da başka ücretli ürün satın almayın. Ücretsiz planın sınırlarına ulaşılması durumunda hizmet kesilebilir; yükseltme yapmayın. Hesap düzeyindeki limitler diğer Workers uygulamalarıyla paylaşılabilir.
- Ücretsiz Workers planı şu anda günde 100.000 dinamik istek ve istek başına 10 ms CPU süresi sağlar. Statik varlık sunumu ayrı değerlendirilir. Cloudflare'ın güncel koşulları: https://developers.cloudflare.com/workers/platform/limits/ ve https://developers.cloudflare.com/workers/platform/pricing/
- Gemini'nin ücretsiz katmanı her model veya özelliği kapsamayabilir; özel ses tasarımı da erişim ve kotaya tabidir. Anahtar oluştururken ve üretimden önce Google hesabınızın faturalandırma ve model koşullarını kontrol edin: https://ai.google.dev/gemini-api/docs/pricing

## Kurulum gerektirmeyen yayınlama

Bu arşivi bilgisayarınızda çıkartın. ZIP dosyasını doğrudan depoya yüklemeyin.

1. GitHub'da AyseHYilmaz/Tini_lab deponuza gidin. Mevcut sürümü korumak isterseniz önce bir web-v1.1 dalı oluşturun veya ayrı bir depo açın. Yeni dosyaları deponun köküne yükleyin: src/, public/, tests/, worker.ts, wrangler.jsonc, package.json, package-lock.json, index.html, tsconfig.json, vite.config.ts, metadata.json, README.md, .gitignore. Eski server.ts ve TiniLab_Baslat.cmd bu dağıtımda gerekli değildir. Eski kilit dosyaları (bun.lock, yarn.lock vb.) varsa karışıklık olmaması için kaldırın. Deponuza hiçbir API anahtarı veya .env dosyası yüklemeyin.
2. https://dash.cloudflare.com/ adresinden Cloudflare hesabınıza giriş yapın. Workers planının **Free** olduğunu doğrulayın. Ücretli plana geçiş veya ücretli ürün etkinleştirme ekranı çıkarsa durun.
3. **Workers & Pages → Create application → Import a repository / Connect to Git** seçeneğini seçin. GitHub bağlantısına yalnızca ilgili depo için izin verin. Tini_lab ve dosyaları yüklediğiniz dalı seçin. (Arayüz sürümüne göre adlar değişebilir.)
4. Worker adı: tini-lab — başka bir ad seçerseniz wrangler.jsonc içindeki name alanını aynı adla değiştirin. Root directory: depo kökü. Build command: npm run build. Deploy command: npx wrangler deploy. Node.js build ortamı için gerekirse NODE_VERSION=24 build değişkenini tanımlayın. Başka environment variable veya secret girmeyin. Cloudflare gerekli paketleri kendi bulut ortamında yükler ve derler.
5. Deploy işleminden sonra oluşturulan HTTPS *.workers.dev adresini açın. Önce /api/health yolunun ok:true döndürdüğünü ve uygulamanın anahtar olmadan açıldığını doğrulayın. Yalnızca doğrulanmış HTTPS adresini kullanıcılarla paylaşın.
6. Kendi anahtarınızla: https://aistudio.google.com/apikey adresinde bir API anahtarı oluşturun ve arayüzdeki **Gemini API bağlantısı** alanına girin. Önce kısa bir Türkçe örnek metinle hazır ses üretimini deneyin; sonra WAV/MP3 ve özel ses tasarımını kontrol edin. Ücret veya kota hatası varsa önce Google hesap ayarlarını kontrol edin; uygulama otomatik ücretli plana geçmez.

Cloudflare git entegrasyonu: https://developers.cloudflare.com/workers/ci-cd/builds/

## Gizlilik ve veriler

Kullanıcı anahtarı tarayıcı oturum belleğinde tutulur; uygulama kalıcı olarak saklamaz. HTTPS üzerinden Tını Lab Worker'ına, oradan sabit Google API adresine istek başlığıyla iletilir. Cloudflare ve Google bu istekleri işler. Uygulama ortak anahtar kullanmaz; key/metin/audio için sunucu logu ve veritabanı tanımlanmaz. Workers gözlemleme özelliği yapılandırmada kapatılmıştır; Cloudflare/Google'ın kendi platform veri uygulamalarına tabidir. Ses üretimi isteğinde store:false gönderilir; özel ses tanımı kullanıcının Google projesinde saklanır. Tarayıcıdaki ses geçmişi ve profil kayıtları cihazda yerel olarak kalabilir; paylaşılan bilgisayarda geçmişi silin. İş bilgisayarında şirketin güvenlik ve veri işleme kurallarına uyun, hassas içerik girmeyin. Anahtarı ayrı bir proje için oluşturmak ve ilgili API ile sınırlandırmak önerilir. Oturumu kapatmak önceden Google'a gönderilen işlemleri geri alamaz.

Ses kontrolü modelin performans talimatlarını takip etmesine bağlıdır; stabilite bir garanti veya kesin bir sayısal model parametresi değildir. Özel ses tasarımı bu sürümde 18 yaş üzeri kurgusal profillerle sınırlandırılmıştır. Ses kataloğu, her kapsam için 50 kayıtlık ilk sayfayı yükler; sağlayıcının erişime izin verdiği sesler gösterilir. Cloudflare Free limitleri nedeniyle ses yanıtları tarayıcıda işlenir; yüksek trafik veya yoğun istek durumunda hizmet geçici olarak durabilir.

## Geliştiriciler için

Yalnızca geliştirme makinesinde Node.js >=22.12 gereklidir. Son kullanıcı ve GitHub-Cloudflare yayınlama için yerel Node.js gerekmez.

- npm ci — bağımlılıkları yükle.
- npm run lint — TypeScript kontrolü.
- npm test — sahte Google yanıtlarıyla çevrimdışı güvenlik ve API testleri.
- npm run build — tarayıcı arayüzünü derle.
- npm run check:deploy — Worker paketleme kontrolü; yayınlamaz.
- npm run dev — yerel (localhost) geliştirme ortamı.

Bu sürüm gerçek Google kotası veya Cloudflare hesabında canlı dağıtım kullanmadan test edilmiştir. Canlı model erişimi, gerçek ses kalitesi ve bulut hesap planı yayın sırasında ayrıca kontrol edilmelidir.
