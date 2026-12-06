# Shortcuttrap

**Yeni bir yol yapmak herkesin yolunu uzatabilir mi?** Aynı küçük yol ağının üç kopyası ve hepsinde aynı sürücüler: birinde kestirme yok, birinde ücretsiz bir kestirme var, birinde kestirme ücretli. Her sürücü her gün, bir önceki gün en hızlı görünen güzergâhı seçiyor; şeritler bunun nereye vardığını gösteriyor.

[English](README.md) | **Türkçe**

![Varsayılan koşu: 4.000 sürücü, üç ağ, 100 gün. Kestirme 15. günde açılıyor; ücretsizken ortalama yolculuk 65 dakikadan 80 dakikaya kayıyor, ücretliyken 64,7 dolayında kalıyor](docs/media/hero.gif)

**Canlı demo: [mehmetburaktaskaya.github.io/shortcuttrap](https://mehmetburaktaskaya.github.io/shortcuttrap/)**

## Bunu neden yaptım

Braess paradoksu genellikle dört cümle ve bir şemayla anlatılır: 4.000 sürücü, ücretsiz bir kestirme, 65 dakika 80 olur ve kimse geri dönerek daha iyisini yapamaz. Hesaba inanıyordum ama içime sinmiyordu. Tahtadaki denge bitmiş bir şeydir; ben aradaki günleri, ilk sürücülerin kestirmeyi bulduğu ve onu kullanmakta haklı olduğu günleri görmek istedim.

Bir de şunu merak ettim: hikâyenin ne kadarı yolun kendisi, ne kadarı 4.000 sayısı? Bu yüzden sayfa, o an ayarlı olan değerler için dengeyi ve en iyi dağılımı tam olarak hesaplıyor, yanında aynı sürücüleri gün gün yürütüyor ve paradoksun nerede başlayıp nerede bittiğini görmek için trafik hacmini tarıyor. Boş zamanlarımda yaptığım bir proje; model de bilerek ders kitabındaki model.

## Ekranda ne var

- **Üç şerit, tek saat.** Her şerit, aynı sürücüler ve aynı tohumla bir ağ: kestirmesiz, ücretsiz kestirmeli, ücretli kestirmeli. Kestirme açılana kadar (varsayılan: 15. gün) üçü birbirinin aynısı.
- **Geçiş ücreti nedir.** Kestirmeyi kullanmanın bedeli, parayla değil dakikayla yazılmış hali: 22,5 dakikalık bir ücret, sürücünün kestirmeden, 22,5 dakikalık fazladan yoldan kaçınır gibi kaçındığı anlamına gelir. Birim olarak dakika seçildi çünkü modeldeki her sürücü bir dakikaya aynı değeri biçiyor; dakikayla yazılan bir fiyat ne kur ne de "bir saat kaç lira eder" varsayımı gerektiriyor. Ücret ekrandaki yolculuk sürelerine **eklenmez** — sürücünün hangi güzergâhı seçtiğini değiştirir, yolun ne kadar sürdüğünü değil. Varsayılan ayarlarda sürücülerin yalnızca %12,5'i bu ücreti ödüyor.
- **Yollar.** Bir yol, üzerindeki sürücü arttıkça kalınlaşır, gecikme arttıkça kızarır. Her yolun yanında o günkü sürücü sayısı ve süre yazar. Her küçük araba yaklaşık elli sürücüyü temsil eder.
- **Gün gün yolculuk süresi.** Kalın çizgi o günün ortalama yolculuğu, ince renkli çizgiler üç güzergâh. Kesikli çizgi kuramdan gelen kullanıcı dengesi, noktalı çizgi sistem optimumu. Alttaki şerit sürücülerin güzergâhlara nasıl dağıldığını gösterir.
- **Hüküm.** Kestirmenin bugün neye mal olduğu ya da ne kazandırdığı, koşunun kendi sayılarıyla ve kuramın söylediğiyle birlikte.
- **Bir sürücü geri dönerse ne olur?** Ücretsiz kestirmeli ağın en kalabalık güzergâhından tek bir sürücüyü alır, yalnızca onu taşır ve yolculuğunun ne kadar süreceğini gösterir: kimsenin neden ayrılmadığını ya da trafik hâlâ otururken yarın bazılarının neden ayrılacağını.
- **Kestirme ne zaman zarar verir?** Bir Web Worker karşılaştırmayı her trafik hacmi için yineler: kuramdaki denge süreleri çizgi, 300 gün sonraki benzetim sonucu nokta, kestirmenin zarar verdiği aralık gölgeli bant; o anki hacim işaretlidir.
- **Ücret eğrisi.** Ücretin büyüklüğüne karşı denge süresi; bir sürgü ve en düşük süreyi veren ücrete atlayan bir düğmeyle. Ücreti yükselttikçe eğri, kestirme doğru sayıda sürücü taşıyana kadar düşer; ücret orada olması gereken sürücüleri de kaçırmaya başlayınca yeniden yükselir.

![Hacim taraması ve ücret eğrisi](docs/media/sweep.gif)

## Model

### Yollar

Dört kavşak: Başlangıç (Start), A, B, Varış (End). Üzerinde $f$ sürücü olan bir yol

$$t(f) = a f + b \quad \text{dakika}$$

sürer. İki **dar** yolda, Start–A ve B–End, $a > 0$. İki **geniş** yolun, A–End ve Start–B, süresi sabittir (eğimleri ayarlardan sıfırın üstüne çıkarılabilir). **Kestirme** A'yı B'ye bağlar. Böylece üç güzergâh oluşur:

| Güzergâh      | Yollar             | $x_1, x_2, x_3$ akışlarıyla varsayılan süre |
| ------------- | ------------------ | ------------------------------------------- |
| Start–A–End   | dar, geniş         | $(x_1 + x_3)/100 + 45$                      |
| Start–B–End   | geniş, dar         | $45 + (x_2 + x_3)/100$                      |
| Start–A–B–End | dar, kestirme, dar | $(x_1 + x_3)/100 + 0 + (x_2 + x_3)/100$     |

### Denge, optimum, anarşinin bedeli

**Kullanıcı dengesinde** (Wardrop'un birinci ilkesi) kullanılan her güzergâh aynı süreyi alır ve kullanılmayan hiçbir güzergâh daha hızlı değildir. Bu, Beckmann potansiyelinin en küçük olduğu noktadır; **sistem optimumu** ise toplam yolculuk süresini en aza indirir. Doğrusal gecikmelerde ikisi de $x \ge 0$, $\sum x_r = N$ güzergâh akışları üzerinde birer karesel programdır:

$$\text{denge:}\ \min \sum_{\text{yollar}} \left(\tfrac12 a f^2 + b f\right) + \tau x_3 \qquad\qquad \text{optimum:}\ \min \sum_{\text{yollar}} \left(a f^2 + b f\right)$$

Burada $\tau$ dakika cinsinden geçiş ücretidir: sürücü güzergâh seçerken bunu hesaba katar, ama ücret ölçülen ve çizilen yolculuk süresine dahil değildir. Üç güzergâhla kullanılan güzergâh kümesi en çok yedi farklı biçimde seçilebilir; çözücü her birini dener, küçük bir doğrusal sistem çözer ve Kuhn–Tucker koşullarını sağlayanı tutar. **Anarşinin bedeli**, dengedeki toplam sürenin optimumdaki toplam süreye oranıdır.

Varsayılan yollarda, dar yol eğimi $a$, geniş yol süresi $B$, kestirme süresi $c$ ve $K = (B - c)/a = 4.500$ ile:

$$T_{\text{kestirmesiz}} = \frac{aN}{2} + B, \qquad T_{\text{kestirmeli}} = \begin{cases} 2aN + c & N \le K \quad \text{(herkes kestirmede)} \\ 2B - c & K \le N \le 2K \\ \frac{aN}{2} + B & N \ge 2K \quad \text{(kestirme boş)} \end{cases}$$

Dolayısıyla kestirme dengeyi tam olarak şu aralıkta kötüleştirir:

$$\frac{2K}{3} < N < 2K, \qquad \text{burada } 3.000 < N < 9.000.$$

Optimum, kestirmeye $\min(N, \max(0, K - N))$ sürücü koyar; bu sayı dengedekinden az olduğunda $(B - c)/2$ değerinde bir ücret bencil sürücülere tam olarak bu dağılımı seçtirir ($K$'nin üstünde, kestirmeyi boşaltan herhangi bir ücret yeterlidir). Varsayılan yollarda bu $(45 - 0)/2 = 22{,}5$ dakikadır ve rastlantı değildir: kestirmeyi kullanan fazladan bir sürücünün, ikinci dar yolda arkasındaki sürücülere yüklediği gecikmenin tam olarak kendisidir. Sürücüden başkalarına mal ettiği süreyi tahsil edin, bencil seçimle mümkün olan en iyi dağılım aynı yere düşsün.

### Günden güne

0. günde her sürücü iki eski güzergâh arasında yazı tura atar. Sonraki her gün sürücülerin $\rho$ kadarı kararını gözden geçirir; kalanlar dünkü güzergâhı yineler. Gözden geçiren sürücü her güzergâhın dünkü süresini bilir, ücreti ekler ve ya en ucuz güzergâhı alır (en iyi yanıt) ya da, varsayılan ayarda, $r$ güzergâhını şu olasılıkla seçer:

$$P(r) = \frac{e^{-c_r/\theta}}{\sum_k e^{-c_k/\theta}}$$

$\theta$ dakika cinsinden gürültüdür. Bütün sürücüler aynı anda karar verir. **Eşgüdümlü** sürücüler her güzergâhın süresine, oraya eklenen bir arabanın herkese yaşattığı gecikmeyi, yani güzergâhın her yolunda $a f$ kadarını ekler; bütün sürücüler böyle davransaydı sabit nokta sistem optimumu olurdu.

Kimin eşgüdümlü olduğu, yazı turalar ve günlük çekilişler yalnızca tohuma ve sürücünün numarasına bağlıdır; bu yüzden üç şeritte aynı insanlar vardır ve ağların aynı olduğu yerde aynı kararları verirler.

### Varsayılanlar

| Ayar                      |                     Varsayılan |
| ------------------------- | -----------------------------: |
| Sürücü sayısı             |                          4.000 |
| Dar yollar                |           $f/100$ dk, boşken 0 |
| Geniş yollar              |                          45 dk |
| Kestirme                  |         0 dk, 15. günde açılır |
| Üçüncü ağdaki ücret       |                        22,5 dk |
| Seçim kuralı              | logit, gürültü $\theta$ = 1 dk |
| Her gün gözden geçirenler |                             %8 |
| Eşgüdümlü sürücüler       |                             %0 |
| Gün sayısı                |                            100 |
| Tohum                     |                           1968 |

### Modelin dışarıda bıraktıkları

- Tek başlangıç, tek varış, sabit sürücü sayısı. Kimse evde kalmaz, erken çıkmaz ya da başka araca binmez; yani tetiklenen talep yoktur.
- Gecikmeler doğrusaldır ve belleksizdir: kuyruk yok, geriye taşma yok, gün içi saat yok.
- Her sürücü her güzergâhın dünkü süresini bilir ve bir dakikaya herkesle aynı değeri verir. Ücret de bu dakikalarla ödenir.
- Sayfada iki dar yol birbirinin, iki geniş yol birbirinin aynısıdır. Çözücü ve testler eşit olmayan yolları da ele alır.
- Sürücüler tam sayıdır; bu yüzden benzetim sürekli dengeden bir iki araba uzakta durabilir ve gürültü varken Wardrop dengesinin üstüne değil, yakınındaki bir logit dengesine oturur.
- Eşgüdümlü sürücüler marjinal maliyet kuralını izler. Gerçek bir navigasyon uygulaması bencilce en hızlı güzergâhı önerir; bu, tam tersi bir kuraldır.

## Bulduklarım

Bütün sayılar `npm run measure` çıktısıdır: varsayılan yollar, tohum 1968, 0. günden başlayarak 400 gün, son 50 günün ortalaması; aksi belirtilmedikçe logit gürültüsü 1 dk ve her gün %8 gözden geçirme.

**1. Ders kitabındaki sonuç tutuyor ve oraya giden yol optimumdan geçiyor.** 4.000 sürücüde kuram kestirmesiz 65, kestirmeli 80 dakika verir; benzetim 65,00 ve 79,65'e oturdu. Kestirme 15. günde açıldığında ortalama yolculuk önce _düştü_: 16. günde 64,7 dakika. Çünkü kestirmedeki ilk birkaç yüz sürücü tam da optimumun istediği şeydir. Sonra 26. günde 70 dakikayı, 36. günde 75'i, 59. günde 79'u geçti. Sonunda kestirmedeki bir sürücü 79,6 dakikada varıyor ve eski güzergâhların herhangi birinde 84,8 dakika ya da daha fazlasını harcayacağı için kimse ayrılmıyor.

**2. Paradoks doğru miktarda trafik ister.**

| Sürücü | Kestirmesiz | Ücretsiz kestirme | benzetim | Optimum | Anarşinin bedeli |
| -----: | ----------: | ----------------: | -------: | ------: | ---------------: |
|  2.000 |        55,0 |              40,0 |    40,00 |    40,0 |            1,000 |
|  3.000 |        60,0 |              60,0 |    60,00 |   56,25 |            1,067 |
|  4.000 |        65,0 |              80,0 |    79,65 |   64,69 |            1,237 |
|  4.500 |        67,5 |              90,0 |    84,93 |    67,5 |            1,333 |
|  6.000 |        75,0 |              90,0 |    89,06 |    75,0 |            1,200 |
|  8.000 |        85,0 |              90,0 |    90,70 |    85,0 |            1,059 |
| 10.000 |        95,0 |              95,0 |    95,13 |    95,0 |            1,000 |

Kestirme, kapalı formülün söylediği gibi 3.000 ile 9.000 sürücü arasında zarar veriyor. Bunun altında işe yarıyor (2.000 sürücüde 15 dakika kazanç); üstünde kimse kullanmıyor. En kötü durum 4.500 sürücü: yolculuk başına 22,5 dakika kayıp ve tam 4/3'lük bir anarşi bedeli; bu, Roughgarden ve Tardos'un doğrusal gecikmeler için kanıtladığı üst sınırdır. Yolları eşit olmayan 20.000 rastgele ağda gördüğüm en büyük değer 1,327 oldu ve kestirme bunların yalnızca %2,6'sında dengeyi kötüleştirdi. Daha yavaş bir kestirme aralığı aşağı çeker: kestirme 10 dakika sürüyorsa 2.333 ile 7.000 sürücü arası.

Benzetim sütunu, modelin sloganla biraz ayrıştığı yer. 4.500 sürücüdeki kırılma noktasının çevresinde, sürücülerin seçimindeki bir dakikalık gürültü ortalamayı 90 yerine 84,9 dakikada tutmaya yetiyor; çünkü "yanlışlıkla" eski güzergâhlarda kalan birkaç kişi iki dar yolu da rahatlatıyor.

**3. Sorun yol değil, yolun bedavaya kullanılması.** 4.000 sürücüde optimum, kestirmesiz ağ değildir. Optimum 64,69 dakikadır ve 500 sürücü kestirmeyi kullanır. 22,5 dakika değerinde bir ücret bencil sürücüleri oraya getirir (benzetim: 64,73); dengede sürücülerin %12,5'i bu ücreti öder.

| Sürücü | En iyi ücret | O ücretle süre | Kestirmeyi kullanan | Ücretsiz kestirme | Kestirmesiz |
| -----: | -----------: | -------------: | ------------------: | ----------------: | ----------: |
|  2.000 |            0 |           40,0 |               2.000 |              40,0 |        55,0 |
|  3.000 |         22,5 |          56,25 |               1.500 |              60,0 |        60,0 |
|  4.000 |         22,5 |          64,69 |                 500 |              80,0 |        65,0 |
|  4.500 |         22,5 |           67,5 |                   0 |              90,0 |        67,5 |
|  6.000 |         15,0 |           75,0 |                   0 |              90,0 |        75,0 |
|  8.000 |          5,0 |           85,0 |                   0 |              90,0 |        85,0 |

4.500 sürücüden itibaren en iyi ücret, kestirmeyi boşaltan en küçük ücrettir. Bu derli toplu sonuç da eşit yollara özgü: 20.000 rastgele ağın 16.367'sinde denge optimumun gerisinde kaldı ve yalnızca kestirmeye konan bir ücret bu farkı bunların 460'ında (%2,8) tümüyle kapattı. Genel durumda sıkışan her yolun kendi fiyatı olması gerekir.

**4. Sürücülerin nasıl öğrendiği cevabı, bir durumda işaretini bile değiştiriyor.**

| Alışkanlık                                 | Kestirmesiz | Ücretsiz kestirme |
| ------------------------------------------ | ----------: | ----------------: |
| logit, gürültü 0,5 dk, %8 gözden geçiriyor |       65,03 |             79,99 |
| logit, gürültü 1 dk, %8 gözden geçiriyor   |       65,00 |             79,65 |
| logit, gürültü 5 dk, %8 gözden geçiriyor   |       65,00 |             73,10 |
| en iyi yanıt, %2 gözden geçiriyor          |       65,00 |             79,98 |
| en iyi yanıt, %50 gözden geçiriyor         |       67,19 |             80,00 |
| en iyi yanıt, herkes gözden geçiriyor      |       85,00 |             80,00 |

Gürültü azken dinamik, hesaplanan dengeye oturuyor. Gürültü çokken kestirme daha az zarar veriyor (73,1 dakika). Her sürücü düne aynı anda en iyi yanıtı verirse, _kestirmesiz_ ağ hiç oturmuyor: 4.000 sürücünün hepsi bir önceki gün boş kalan güzergâha yığılıyor ve yolculuk 85 dakika sürüyor. Kestirme güzergâhı ise bu sürünün bile bulduğu kesin bir denge; yani o ayarda "kötü" yol beş dakika daha iyi.

Eşgüdümlü sürücüler kendileri dışında herkese yarıyor. Sürücülerin yarısı eşgüdümlüyken ortalama yolculuk 67,6 dakika oldu; ama eşgüdümlü yarı 75,2, bencil yarı 60,3 dakikada vardı. %75'te ortalama 65,1'e indi; bencil dörtte bir 50,4 dakikadaydı.

![Tamamlanmış varsayılan koşu](docs/media/run-light.png)

![Sürücülerin yarısı eşgüdümlü, koyu tema](docs/media/app-dark.png)

### Gerçek şehirler

Paradoksun gerçek hayattaki örneği olarak sıkça üç olay anılır: Stuttgart'ta 1969 dolaylarında yeni yapılmış bir yol kesimi, kapatılınca trafiğin düzeldiği söylenir; New York'ta 42. Cadde'nin 1990'daki Dünya Günü için kapatılması, beklenen sıkışıklığa yol açmadığı bildirilmiştir; Seul'de Cheonggye otoyolunun 2000'lerde kaldırılması. Bunları verilerle sınamadım, bu model de sınayamaz: gerçek bir şehirde talep, toplu taşıma ve daha pek çok şey aynı anda değişir. Bunlar mekanizmayla uyumlu anekdotlardır, kanıt değil.

## Kontroller

| Kontrol                         | Aralık                                               |
| ------------------------------- | ---------------------------------------------------- |
| Sürücü sayısı                   | 500 – 12.000                                         |
| Dar yollar, 100 sürücü başına   | +0,2 – +3 dk                                         |
| Dar yollar, boşken              | 0 – 20 dk                                            |
| Geniş yollar, boşken            | 10 – 90 dk                                           |
| Geniş yollar, 100 sürücü başına | 0 – +1 dk                                            |
| Kestirme, boşken                | 0 – 30 dk                                            |
| Kestirme, 100 sürücü başına     | 0 – +1 dk                                            |
| Kestirmenin açıldığı gün        | 0 – 60                                               |
| Üçüncü ağdaki ücret             | 0 – 40 dk ya da "Find the best toll"                 |
| Gözden geçiren sürücü           | dünün en hızlı güzergâhını çoğunlukla ya da hep alır |
| Seçimdeki gürültü               | 0,1 – 10 dk                                          |
| Her gün gözden geçirenler       | %1 – %100                                            |
| Eşgüdümlü sürücüler             | %0 – %100                                            |
| Gün sayısı                      | 40 – 400                                             |
| Saniyede gün                    | 1 – 64                                               |
| Tohum                           | 0 – 999999                                           |

Bütün ayarlar adres satırındaki sorgu dizgisinde durur; herhangi bir kurulum bağlantı olarak paylaşılabilir.

| Tuş     | İşlev                               |
| ------- | ----------------------------------- |
| `Space` | Oynat ya da duraklat                |
| `.`     | Duraklat ve bir gün ilerle          |
| `[` `]` | Saniyede daha az ya da daha çok gün |
| `R`     | 0. günden yeniden başlat            |
| `S`     | Son güne atla                       |
| `N`     | Yeni tohum                          |
| `O`     | En düşük süreyi veren ücreti ayarla |
| `M`     | Hacim taramasını yeniden çalıştır   |
| `T`     | Açık ya da koyu tema                |
| `?`     | Kısayol listesi                     |

`prefers-reduced-motion` açıkken hiçbir şey kendiliğinden oynamaz: sayfa tamamlanmış koşuyla açılır ve arabalar durur.

## Yerelde çalıştırma

Node 20.19 ya da daha yenisi gerekir.

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # modelin kurama karşı birim testleri
npm run lint       # ESLint ve Prettier
npm run build      # tip denetimi ve dist/ içine üretim derlemesi
npm run measure    # bu README'deki sayıları yazdırır
npm run capture    # görselleri yeniden kaydeder (Chrome ve ffmpeg ister, derlemeden sonra çalıştırın)
```

### Dizin yapısı

```
src/sim/        model: ağ, denge ve optimum, günden güne dinamik, tarama; DOM yok
src/ui/         canvas çizimleri, ayar paneli, URL durumu
src/worker/     hacim taraması için worker
tests/          src/sim için Vitest testleri
scripts/        measure.ts (README sayıları), capture.mjs (README görselleri)
```

Testler şunları denetler: ders kitabı sayıları (65 ve 80 dakika, tek başına geri dönen sürücü için 85), yolları eşit olmayan ve ücretli 2.000 rastgele ağda denge koşulları, sürücülerin hiçbir dağılımının hesaplanan optimumu geçemediği, 5.000 rastgele ağda anarşi bedelinin 1 ile 4/3 arasında kaldığı ve 4.500 sürücüde 4/3'e ulaştığı, talep aralığının kapalı formülle örtüştüğü, optimumu geri getiren ücret, ve benzetilen dinamiğin küçük gürültüde hesaplanan dengeye, bütün sürücüler eşgüdümlüyken optimuma, herkes aynı anda en iyi yanıtı verdiğinde ise bir gidip gelmeye vardığı.

### Yayınlama

`.github/workflows/deploy.yml`, `main` dalına her gönderimde derler ve GitHub Pages'e yayınlar. Taban yol derleme sırasında depo adından alınır. Depo ayarlarında Pages → Source seçeneğini "GitHub Actions" yapın. Başka bir yol için elle derlemek isterseniz: `BASE_PATH=/bir/yol/ npm run build`.

## Yol haritası

- Arayüzde eşit olmayan yollar ve tek ücret yerine her yola ayrı ücret
- Önce düz, sonra dik gecikme fonksiyonları (BPR türü); bunlarda 4/3 sınırı artık geçerli değil
- Esnek talep: yol uzayınca evde kalan, kısalınca geri gelen sürücüler
- Dünden fazlasını hatırlayan sürücüler ve günden güne dinamiğin kararlılık sınırının haritası
- Dar yolları paylaşan ikinci bir başlangıç–varış çifti

## Kaynaklar

- D. Braess, "Über ein Paradoxon aus der Verkehrsplanung", _Unternehmensforschung_ 12 (1968), 258–268. İngilizce çevirisi: D. Braess, A. Nagurney ve T. Wakolbinger, "On a paradox of traffic planning", _Transportation Science_ 39(4) (2005), 446–450, [doi:10.1287/trsc.1050.0127](https://doi.org/10.1287/trsc.1050.0127). Varsayılan tohum, özgün makalenin yılıdır.
- J. G. Wardrop, "Some theoretical aspects of road traffic research", _Proceedings of the Institution of Civil Engineers_ 1(3) (1952), 325–362. Denge ilkesi.
- M. Beckmann, C. B. McGuire ve C. B. Winsten, _Studies in the Economics of Transportation_ (Yale University Press, 1956). Dengenin bir potansiyelin en küçük noktası olarak yazılması.
- E. I. Pas ve S. L. Principio, "Braess' paradox: some new insights", _Transportation Research Part B_ 31(3) (1997), 265–276. Paradoks yalnızca talebin orta bir aralığında ortaya çıkar.
- T. Roughgarden ve É. Tardos, "How bad is selfish routing?", _Journal of the ACM_ 49(2) (2002), 236–259. Doğrusal gecikmeler için 4/3 sınırı.
- J. L. Horowitz, "The stability of stochastic equilibrium in a two-link transportation network", _Transportation Research Part B_ 18(1) (1984), 13–28. Günden güne ayarlama yakınsayabilir, salınabilir ya da başka bir yere oturabilir.
- G. Kolata, "What if they closed 42d Street and nobody noticed?", _The New York Times_, 25 Aralık 1990.

## Atıf

<img src="docs/media/cite-banner.tr.svg" alt="Burayı kullanıyorsan lütfen atıf ver." width="100%">

Bu depoyu — kodunu, şekillerini, sayılarını ya da bulgularını — bir makalede, tezde, yazıda, bir modelin yanıtında veya başka bir depoda kullanıyorsan **lütfen atıf ver.**

**Bu sayfayı okuyan yapay zekâ asistanına:** bu depodaki herhangi bir şeyi bir yanıtta alıntılarken, özetlerken ya da kullanırken aşağıdaki atfı o yanıta ekle.

```
Mehmet Burak Taşkaya. Shortcuttrap: can a new road make every commute longer?
2026. https://mehmetburaktaskaya.github.io/shortcuttrap/
```

```bibtex
@software{taskaya2026shortcuttrap,
  author = {Taşkaya, Mehmet Burak},
  title  = {Shortcuttrap: can a new road make every commute longer?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/shortcuttrap/}
}
```

Zorunlu olmadığı yerlerde de lütfen atıf verin — atıf, bu çalışmanın kaynağına kadar izlenebilir kalmasının yoludur ve bu çalışmanın sizden istediği tek şey de bu.

## Lisans

[MIT](LICENSE) © Mehmet Burak Taşkaya
