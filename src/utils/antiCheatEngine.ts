export type AntiCheatMediaType = 'anime' | 'manga';

export interface AntiCheatQuestion {
  id: string;
  question: string;
  options: string[];
  correct?: number;
  verifyOnServer?: boolean;
  bankKey?: string;
  difficulty?: 'medium' | 'hard';
  hint?: string;
}

export interface AntiCheatBankRecord {
  bankKey: string;
  mediaType: AntiCheatMediaType;
  title: string;
  englishTitle?: string;
  season: number;
  source: 'curated' | 'gemini' | 'local';
  questions: Array<{
    id: string;
    question: string;
    options: [string, string, string, string] | string[];
    correct: number;
    difficulty?: 'medium' | 'hard';
  }>;
  createdAt: number;
  updatedAt: number;
}

export interface AntiCheatBankIndexItem {
  bankKey: string;
  mediaType: AntiCheatMediaType;
  title: string;
  season: number;
  source: string;
  questionCount: number;
  updatedAt: number;
}

export interface AntiCheatQuizRequest {
  title: string;
  englishTitle?: string;
  mediaType?: AntiCheatMediaType;
  season?: number;
  totalCount?: number;
  synopsis?: string;
  characters?: string[];
  genres?: string[];
}

export interface AntiCheatLockStatus {
  locked: boolean;
  remainingMs: number;
  strikes: number;
  lockLevel: number;
  lockedUntil: number;
}

interface CuratedQuizEntry {
  match: string[];
  mediaType?: AntiCheatMediaType | 'both';
  season?: number;
  questions: Array<{
    question: string;
    options: [string, string, string, string];
    correct: number;
    difficulty?: 'medium' | 'hard';
  }>;
}

const CURATED_ANTI_CHEAT_BANK: CuratedQuizEntry[] = [
  // === Attack on Titan ===
  {
    match: ['attack on titan', 'shingeki', 'هجوم العمالقة'],
    mediaType: 'both',
    season: 1,
    questions: [
      {
        question: 'في نهاية الموسم الأول من هجوم العمالقة (مقاطعة ستوهيس)، من تبيّن أنها العملاقة الأنثى التي قاتلت إيرين؟',
        options: ['آني ليونهارت', 'ميكاسا أكرمان', 'هيستوريا ريس', 'ساشا براوس'],
        correct: 0,
      },
      {
        question: 'ما الاكتشاف الصادم الذي ظهر خلف شقوق سور سينا في ختام الموسم الأول بعد تبلور آني؟',
        options: ['عملاق ضخم حي مدفون داخل الجدار', 'غرفة قيادة تابعة لعائلة ريس', 'مدفع قديم مضاد للعمالقة', 'بوابة سرية تؤدي إلى القبو'],
        correct: 0,
      },
    ],
  },
  {
    match: ['attack on titan', 'shingeki', 'هجوم العمالقة'],
    mediaType: 'both',
    season: 2,
    questions: [
      {
        question: 'من الذي كشف هويته فوق الجدار في الموسم الثاني بأنه العملاق المدرع والعملاق الضخم على التوالي؟',
        options: ['راينر براون وبيرتولت هوفر', 'زيكي ييغر وبيك فينغر', 'إيروين سميث وليفاي أكرمان', 'جان كيرشتاين وكوني سبرينغر'],
        correct: 0,
      },
      {
        question: 'ما القدرة التي أيقظها إيرين لأول مرة في الحلقة الأخيرة من الموسم الثاني عندما لمس العملاقة المبتسمة؟',
        options: ['قدرة الإحداثي (التحكم بالعمالقة)', 'التصلب البلوري الكامل', 'إطلاق صواعق البرق الأحمر', 'استدعاء عملاق مطرقة الحرب'],
        correct: 0,
      },
    ],
  },
  {
    match: ['attack on titan', 'shingeki', 'هجوم العمالقة'],
    mediaType: 'both',
    season: 3,
    questions: [
      {
        question: 'في نهاية معركة استعادة شيغانشينا، من تم اختياره لحقنه بمصل العملاق ليرث العملاق الضخم؟',
        options: ['أرمين أرليرت', 'إيروين سميث', 'هانجي زوي', 'جان كيرشتاين'],
        correct: 0,
      },
      {
        question: 'ما الحقيقة الكبرى التي كشفتها مذكرات غريشا ييغر داخل القبو في نهاية الموسم الثالث؟',
        options: ['أن البشرية تعيش بازدهار خارج الأسوار وأنهم شعب إلديا', 'أن العمالقة جاؤوا من كوكب آخر', 'أن الأسوار بُنيت قبل عشرين عاماً فقط', 'أن إيروين هو الملك الشرعي للجزيرة'],
        correct: 0,
      },
    ],
  },
  {
    match: ['attack on titan', 'shingeki', 'هجوم العمالقة'],
    mediaType: 'both',
    season: 4,
    questions: [
      {
        question: 'ما اسم الخطة المدمرة التي فعّلها إيرين ييغر بعد بلوغه مسارات يمير في الموسم الأخير؟',
        options: ['دك الأرض (The Rumbling)', 'خطة القتل الرحيم', 'تحرير ليبيريو', 'الدرع الحديدي العظيم'],
        correct: 0,
      },
      {
        question: 'ما الثمن الذي انتهى به صراع ميكاسا مع إيرين لإنهاء لعنة العمالقة في الخاتمة؟',
        options: ['قتلت إيرين بنفسها داخل فم العملاق المؤسس', 'تخلت عن سيفها وأعادت يمير للحياة', 'سجنته في بلورة دائمة مع آني', 'استعادت قوته لتحويله إلى إنسان عادي'],
        correct: 0,
      },
    ],
  },

  // === Demon Slayer ===
  {
    match: ['demon slayer', 'kimetsu', 'قاتل الشياطين'],
    mediaType: 'both',
    season: 1,
    questions: [
      {
        question: 'من هو القمر السفلي الخامس الذي قاتله تانجيرو في جبل ناتاغومو وأيقظ ضده رقصة إله النار؟',
        options: ['روي (شيطان العناكب)', 'إنمو (شيطان الأحلام)', 'كيوجاي (شيطان الطبول)', 'غيوتارو'],
        correct: 0,
      },
      {
        question: 'من الذي أنقذ تانجيرو من ضربة روي القاتلة وأنهى القتال بقطع رأسه بسهولة تامة؟',
        options: ['غيو توميوكا (هاشيرا الماء)', 'كيوجورو رينغوكو', 'تينغين أوزوي', 'سانيمي شينازوغاوا'],
        correct: 0,
      },
    ],
  },
  {
    match: ['demon slayer', 'kimetsu', 'قاتل الشياطين'],
    mediaType: 'both',
    season: 2,
    questions: [
      {
        question: 'أي هاشيرا قاد مهمة حي الترفيه بجانب تانجيرو ضد داكي وغيوتارو؟',
        options: ['تينغين أوزوي', 'مويتشيرو توكيتو', 'ميتسوري كانروجي', 'أوباناي إيغورو'],
        correct: 0,
      },
      {
        question: 'ما الشرط الحاسم لهزيمة القمر العلوي السادس (داكي وغيوتارو) نهائياً؟',
        options: ['قطع رأسيهما معاً في اللحظة نفسها', 'إخراجهما إلى ضوء القمر المكتمل', 'تدمير وشاح داكي فقط دون المساس بغيوتارو', 'إطلاق تنفس الشمس ثلاث مرات متتالية'],
        correct: 0,
      },
    ],
  },
  {
    match: ['demon slayer', 'kimetsu', 'قاتل الشياطين'],
    mediaType: 'both',
    season: 3,
    questions: [
      {
        question: 'ما المعجزة غير المسبوقة التي حدثت لنيزوكو في نهاية آرك قرية صانعي السيوف؟',
        options: ['نجت من أشعة الشمس وتحدثت دون أن تحترق', 'عادت بشرية بالكامل وتعلمت تنفس الماء', 'امتصت قوة هانتينغو وأصبحت هاشيرا', 'أيقظت سيف نيتشيرين أحمر بنفسها'],
        correct: 0,
      },
      {
        question: 'أي قمرين علويين هاجما قرية صانعي السيوف في الموسم الثالث؟',
        options: ['غيوكو وهانتينغو', 'أكازا ودوما', 'كوكوشيبو وأكازا', 'داكي وكايغاكو'],
        correct: 0,
      },
    ],
  },
  {
    match: ['demon slayer', 'kimetsu', 'قاتل الشياطين'],
    mediaType: 'both',
    season: 4,
    questions: [
      {
        question: 'بماذا انتهى موسم تدريب الهاشيرا بعد وصول موزان إلى قصر أوياشيكي؟',
        options: ['سقوط جميع الهاشيرا وتانجيرو داخل قلعة اللانهاية', 'القضاء على موزان خارج القصر مباشرة', 'هروب نیزوكو نحو جبل فوجي', 'تتويج زينيتسو كقائد جديد للفيلق'],
        correct: 0,
      },
    ],
  },

  // === Jujutsu Kaisen ===
  {
    match: ['jujutsu kaisen', 'جوجوتسو'],
    mediaType: 'both',
    season: 1,
    questions: [
      {
        question: 'ما التقنية العالية التي نجح ميغومي فوشيغورو في تفعيلها لأول مرة في ختام الموسم الأول؟',
        options: ['توسيع المجال: حديقة الظلال الخيالية', 'استدعاء الجنرال ماهوراغا', 'التقنية الملعونة العكسية', 'الوميض الأسود الرباعي'],
        correct: 0,
      },
      {
        question: 'أي خصمين واجههما يوجي ونوبارا في الحلقة الأخيرة من الموسم الأول؟',
        options: ['إيسو وكيتشيزو (أخوا اللعنة)', 'ماهيتو وجوغو', 'شوسو وهانامي', 'داغون وتوجي'],
        correct: 0,
      },
    ],
  },
  {
    match: ['jujutsu kaisen', 'جوجوتسو'],
    mediaType: 'both',
    season: 2,
    questions: [
      {
        question: 'ما الأداة الملعونة الخاصة التي استُخدمت لختم غوجو ساتورو في حادثة شيبويا؟',
        options: ['بوابة سجن العالم (Prison Realm)', 'رمح السماء المقلوب', 'الحبل الأسود', 'سيف تقسيم الأرواح'],
        correct: 0,
      },
      {
        question: 'من هو الكيان الذي كان يسيطر على جسد غيتو سوغورو ويقود خطة الختم في شيبويا؟',
        options: ['كينجاكو', 'سوكونا', 'ماهيتو', 'تيغين'],
        correct: 0,
      },
    ],
  },

  // === One Piece ===
  {
    match: ['one piece', 'ون بيس'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما الاسم الحقيقي لفاكهة الشيطان الخاصة بلوفي كما كُشف في ذروة آرك وانو؟',
        options: ['هيتو هيتو نو مي: نموذج نيكا', 'غومو غومو نو مي المطورة', 'زوآن التنين الأبيض', 'باراميسيا الارتداد الملكي'],
        correct: 0,
      },
      {
        question: 'من الذي وجّه الضربة الحاسمة لكايدو في معركة أونيغاشيما؟',
        options: ['لوفي بهيئة الجير الخامس (باجرانغ غان)', 'لاو وكيد معاً باستخدام الإيقاظ', 'زورو بضربة أشورا الأخيرة', 'ياماتو ومومونوسوكي'],
        correct: 0,
      },
      {
        question: 'من أنقذ لوفي ونقله خارج جزيرة المارينفورد في غواصته بعد الحرب؟',
        options: ['ترافالغار لاو', 'سيلفرز رايلي', 'بارثولوميو كوما', 'ماركو العنقاء'],
        correct: 0,
      },
    ],
  },

  // === Naruto / Shippuden ===
  {
    match: ['naruto', 'ناروتو'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما هو سر قدرة المانجيكيو شارينغان الخاصة بأوبيتو والتي سمحت له بالمرور عبر الهجمات؟',
        options: ['كاموي (بُعد جيب خاص به)', 'تسوكويومي اللانهائية', 'كوتواماتسوكامي', 'إيزانامي الأبدية'],
        correct: 0,
      },
      {
        question: 'من كان العقل المدبر الذي طعن مادارا من الخلف في نهاية الحرب الرابعة لإحياء كاغويا؟',
        options: ['زيتسو الأسود', 'أوبيتو أوتشيها', 'كابوتو ياكوشي', 'أوروتشيمارو'],
        correct: 0,
      },
      {
        question: 'في المواجهة النهائية بين ناروتو وساسكي بوادي النهاية، بأي حالة انتهى قتالهما؟',
        options: ['خسر كل منهما ذراعه واعترف ساسكي بهزيمته', 'قُتل ساسكي ودفن في الوادي', 'انتصر ساسكي وغادر كونوها للأبد', 'انتهى القتال بتدخل إيتاتشي لإيقافهما'],
        correct: 0,
      },
    ],
  },

  // === Death Note ===
  {
    match: ['death note', 'مذكرة الموت'],
    mediaType: 'both',
    questions: [
      {
        question: 'من الذي كتب اسم لايت ياغامي في مذكرة الموت في المشهد الأخير لينهي حياته؟',
        options: ['الشينيغامي ريوك', 'نير', 'تيرو ميكامي', 'ماتسودا'],
        correct: 0,
      },
      {
        question: 'ما الخطأ القاتل الذي ارتكبه تيرو ميكامي وأدى لكشف لايت في المستودع الأصفر؟',
        options: ['كشف مكان المذكرة الحقيقية عندما حاول قتل تاكادا', 'كتب اسمه الحقيقي بالخطأ في الغلاف', 'أرسل نسخة منها لمقر الشرطة اليابانية', 'سلم المذكرة لنير دون أن يشعر'],
        correct: 0,
      },
    ],
  },

  // === Solo Leveling ===
  {
    match: ['solo leveling', 'سولو ليفلينج'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما هي المهنة السرية التي حصل عليها سونغ جين-وو بعد اجتياز مهمة تغيير المهنة وهزيمة إغريس؟',
        options: ['عاهل الظلال (Shadow Monarch)', 'سيد السحر الأسود', 'إمبراطور الجليد', 'ملك الموتى العادي'],
        correct: 0,
      },
      {
        question: 'ما الكلمة التي أطلقها سونغ جين-وو لإيقاظ ظل إغريس لأول مرة؟',
        options: ['انهض (Arise)', 'استيقظ (Awaken)', 'اتبعني (Follow)', 'عود (Return)'],
        correct: 0,
      },
    ],
  },

  // === Hunter x Hunter ===
  {
    match: ['hunter x hunter', 'هنتر'],
    mediaType: 'both',
    questions: [
      {
        question: 'كيف تمكّن الرئيس نيتيرو من هزيمة ملك النمل ميرويم فعلياً في نهاية معركتهما؟',
        options: ['بتفجير قنبلة وردة الرجل الفقير السامة داخل قلبه', 'بضربة الكف المئوية الأخيرة وحدها', 'بختم النين الخاص بميرويم إلى الأبد', 'بتدخل غون وكيلوا في اللحظة الحاسمة'],
        correct: 0,
      },
      {
        question: 'مع من لعب ميرويم لعبته الأخيرة قبل أن يستسلم لسم الوردة؟',
        options: ['كوموغي', 'نيفر بيتو', 'شاوبوف', 'مونتوثويوبي'],
        correct: 0,
      },
    ],
  },

  // === Fullmetal Alchemist ===
  {
    match: ['fullmetal alchemist', 'الخيميائي المعدني'],
    mediaType: 'both',
    questions: [
      {
        question: 'بماذا ضحى إدوارد إلريك أمام بوابة الحقيقة لاستعادة جسد شقيقه ألفونس كاملاً؟',
        options: ['ببوابته الخيميائية وقدرته على استخدام الخيمياء للأبد', 'بحجر الفلاسفة الأحمر', 'بذراعه اليمنى فقط', 'بذكرياته عن عائلته'],
        correct: 0,
      },
      {
        question: 'ما الاسم الحقيقي للشخصية المسماة "الأب" الذي أنشأ الهومونكولوس السبعة؟',
        options: ['القزم في القارورة (هومونكولوس)', 'فون هوهنهايم', 'برادلي الملك', 'سكار'],
        correct: 0,
      },
    ],
  },

  // === Code Geass ===
  {
    match: ['code geass', 'كود غياس'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما اسم الخطة النهائية التي نفذها لولوش مع سوزاكو لإزالة كراهية العالم في ختام Code Geass؟',
        options: ['مرثية زيرو (Zero Requiem)', 'التمرد الأسود الكبير', 'عهد السلام الإمبراطوري', 'عملية سقوط بريطانيا'],
        correct: 0,
      },
      {
        question: 'من الذي أدى دور "زيرو" أمام العالم لقتل لولوش وفق خطتهما السرية؟',
        options: ['سوزاكو كوروروغي', 'كالين كوزوكي', 'سي سي (C.C.)', 'أوجي كانامي'],
        correct: 0,
      },
    ],
  },

  // === Bleach ===
  {
    match: ['bleach', 'بليتش'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما طبيعة القوة الحقيقية التي كان يملكها "العجوز زانجيتسو" الذي عاش داخل إيتشيغو منذ البداية؟',
        options: ['مظهر يوهاتش وقوة الكوينسي التي كبتت قوته كشينيغامي', 'روح ملك الأرواح نفسها', 'شظية من الهوغيوغو', 'هولو قديم من فرقة إسبادا'],
        correct: 0,
      },
      {
        question: 'ما هو السلاح الأخير الذي استعمله أوريو إيشيدا لإيقاف قوة يوهاتش في لحظة الحسم؟',
        options: ['السهم الفضي المصنوع من دماء الأوشفالن', 'بانكاي زانجيتسو الحقيقي', 'سيف ياكوموتو المحترق', 'ختم كيسوكي أوراهارا'],
        correct: 0,
      },
    ],
  },

  // === Steins;Gate ===
  {
    match: ['steins;gate', 'شتاينز غيت'],
    mediaType: 'both',
    questions: [
      {
        question: 'كيف أنقذ أوكابي رينتارو مايوري وكوريسو معاً ليبلغ خط الزمن "بوابة شتاينز"؟',
        options: ['تظاهر بموت كوريسو أمام نسخته الماضية ليخدع الزمن دون كسر الحدث', 'دمر آلة الميكروويف قبل إرسال أول رسالة', 'سافر إلى عام 1998 ليمحو تذكره لكوريسو', 'استسلم لقدر ألفا وترك مايوري وحدها'],
        correct: 0,
      },
    ],
  },

  // === Vinland Saga ===
  {
    match: ['vinland saga', 'فينلاند ساغا'],
    mediaType: 'both',
    questions: [
      {
        question: 'في نهاية الموسم الأول من Vinland Saga، كيف سقط أسكيلاد وأنهى حلمه بحماية ويلز؟',
        options: ['قُتل على يد كانوت بعدما أعدم أسكيلاد الملك سوين أمام الجميع', 'قتله ثورفين في مبارزة شرف', 'تسمم على يد ثوركيل', 'غرق أثناء العبور إلى إنجلترا'],
        correct: 0,
      },
      {
        question: 'في الموسم الثاني (آرك المزرعة)، ما القرار الذي غيّر حياة ثورفين بعد لقاء إينار؟',
        options: ['التخلي عن الانتقام والوعد ببناء أرض سلام بلا حروب أو عبيد', 'الانضمام لحرس الملك كانوت', 'مطاردة ثوركيل للانتقام لأبيه', 'العودة إلى فرقة قراصنة أسكيلاد'],
        correct: 0,
      },
    ],
  },

  // === Frieren ===
  {
    match: ['frieren', 'فريرين'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما الهدف الرئيسي للرحلة الطويلة التي بدأتها فريرين بعد وفاة هيميل؟',
        options: ['الوصول إلى أوريول (أرض أرواح الموتى) لتتحدث مع هيميل مجدداً', 'إعادة إحياء ملك الشياطين لتختبر سحرها', 'جمع جميع التعويذات الممنوعة لقتل سيريه', 'حكم أكاديمية السحر الملكية'],
        correct: 0,
      },
      {
        question: 'من الذي هزمته فريرين في اختبار الساحر من الدرجة الأولى في النسخة المطابقة داخل الزنزانة؟',
        options: ['نسختها المطابقة بمساعدة فيرن بعد كشف ثغرة رصد المانا', 'سيريه شخصياً في نزال فردي', 'أورا بالميزان السحري', 'شتارك بتقنية القتل القريب'],
        correct: 0,
      },
    ],
  },

  // === Berserk ===
  {
    match: ['berserk', 'بيرسيرك'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما التضحية الكبرى التي قدّمها غريفيث خلال "الكسوف" ليُبعث كفيمتو؟',
        options: ['فرقة الصقر بالكامل التي حاربت من أجل حلمه', 'سيفه وممتلكات المملكة', 'بصره وصوته فقط', 'ولاءه لملك ميدلاند'],
        correct: 0,
      },
      {
        question: 'من أنقذ غاتس وكاسكا من قلب الكسوف وأخرجهما إلى عالم البشر؟',
        options: ['فارس الجمجمة (Skull Knight)', 'زود الخالد', 'جودو الحداد', 'ريكرت'],
        correct: 0,
      },
    ],
  },

  // === Vagabond ===
  {
    match: ['vagabond', 'فاغابوند'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما المعركة الأسطورية التي حطمت غرور موساشي وأقعدته ليعيد اكتشاف معنى القوة في المزرعة؟',
        options: ['نزاله الدموي وحيداً ضد سبعين مقاتلاً من مدرسة يوشيوكا', 'هزيمته الأولى أمام كوجيرو في الجزيرة', 'مبارزته السلمية مع الراهب تاكوان', 'صراعه مع بايكين على الجبل'],
        correct: 0,
      },
    ],
  },

  // === Chainsaw Man ===
  {
    match: ['chainsaw man', 'رجل المنشار'],
    mediaType: 'both',
    questions: [
      {
        question: 'من كان المشتبه به الأساسي خلف الخدعة التي أدت لمحاولة قتل دينجي وتدمير قسم السلامة؟',
        options: ['ماكيما (شيطان السيطرة)', 'أكي هاياكاوا', 'باور', 'هيمينو'],
        correct: 0,
      },
    ],
  },

  // === Blue Lock ===
  {
    match: ['blue lock', 'بلو لوك'],
    mediaType: 'both',
    questions: [
      {
        question: 'من سجّل هدف الفوز الحاسم لمنتخب بلو لوك ضد منتخب اليابان تحت 20 سنة؟',
        options: ['إيساغي يويتشي', 'رين إيتوشي', 'ناغي سيشيرو', 'بارو شوي'],
        correct: 0,
      },
    ],
  },

  // === Tokyo Ghoul ===
  {
    match: ['tokyo ghoul', 'طوكيو غول'],
    mediaType: 'both',
    questions: [
      {
        question: 'من هو الغول الذي قام بتعذيب كانيكي وحفّز تحول شعره إلى الأبيض وتبنّيه لفلسفة القوة؟',
        options: ['ياموري (جايسون)', 'أمون كوتارو', 'تسوكياما شو', 'إيتو'],
        correct: 0,
      },
    ],
  },

  // === Mob Psycho 100 ===
  {
    match: ['mob psycho', 'موب سايكو'],
    mediaType: 'both',
    questions: [
      {
        question: 'في ختام Mob Psycho 100، من الذي استطاع أخيراً تهدئة مشاعر موب المتفجرة وإيقاف دمار المدينة؟',
        options: ['ريغين أراتاكا بعد أن اعترف بالحقيقة بأنه لا يملك قوى خارقة', 'تيروكي هانازاوا بقواه النفسية', 'الأستاذ غودا', 'شقيق موب ريتسو باستخدام درع روحي'],
        correct: 0,
      },
    ],
  },

  // === Monster ===
  {
    match: ['monster', 'مونستر'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما هي القصة المصورة التي أثرت في وعي يوهان ليبرت وشكّلت هوسه بفكرة "انعدام الاسم"؟',
        options: ['الوحش الذي بلا اسم (Nameless Monster)', 'الأمير ذو القناع الذهبي', 'الشتاء الأخير في روانهيم', 'أبناء الغابة الصامتة'],
        correct: 0,
      },
    ],
  },

  // === Omniscient Reader ===
  {
    match: ['omniscient reader', 'قارئ وجهة نظر'],
    mediaType: 'manga',
    questions: [
      {
        question: 'ما هي الميزة الفريدة التي يمتلكها كيم دوكجا وتجعله يتفوق على يو جونغهيك في السيناريوهات؟',
        options: ['أنه الشخص الوحيد الذي قرأ رواية نهاية العالم كاملة حتى خاتمتها', 'قدرته على إعادة الزمن كلما مات', 'امتلاكه جسداً منيّعاً منذ البداية', 'سيطرته المباشرة على مكتب الدوكايبي'],
        correct: 0,
      },
    ],
  },

  // === Tower of God ===
  {
    match: ['tower of god', 'برج الإله'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما الخيانة الصادمة التي وقعت في ختام الموسم الأول من Tower of God؟',
        options: ['دفعت راشيل بام من المنصة ليسقط نحو الموت في اختبار الحوت الأبيض', 'خان خون بام وسلمه لجاهار', 'أخفت إيندورسي تذكرة الصعود النهائية', 'كشف هيدون عن إلغاء جميع اختبارات البرج'],
        correct: 0,
      },
    ],
  },

  // === Kingdom ===
  {
    match: ['kingdom', 'كينجدوم'],
    mediaType: 'both',
    questions: [
      {
        question: 'من هو الجنرال الأسطوري الذي أورث شين رمحه (غلـيفه) في لحظاته الأخيرة خلال معركة بايو؟',
        options: ['أوكي (وانغ كي)', 'رين با', 'ريبوكو', 'يوتانوا'],
        correct: 0,
      },
    ],
  },

  // === Re:ZERO ===
  {
    match: ['re:zero', 'ري زيرو'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما هي القدرة التي يمتلكها سوبارو وتسمح له بالعودة لنقطة حفظ معينة كلما مات؟',
        options: ['العودة من الموت (Return by Death)', 'إعادة كتابة الذاكرة الزمنية', 'تبادل الأرواح عند الخطر', 'بوابة الزمن المقلوبة'],
        correct: 0,
      },
    ],
  },

  // === Haikyu!! ===
  {
    match: ['haikyu', 'هايكيو'],
    mediaType: 'both',
    questions: [
      {
        question: 'ما هو الفريق الذي تغلب عليه كاراسونو في نهائي تصفيات محافظة مياغي ليصل إلى البطولة الوطنية؟',
        options: ['شيراتوريزاوا', 'نيكوما', 'آوبا جوساي', 'فوكوروداني'],
        correct: 0,
      },
    ],
  },

  // === Black Clover ===
  {
    match: ['black clover', 'بلاك كلوفر'],
    mediaType: 'both',
    questions: [
      {
        question: 'من هو الشيطان الذي يسكن كتاب السحر الخماسي الخاص بأستا؟',
        options: ['ليبيه (Liebe)', 'زاغريد', 'لوسيفيرو', 'دانتي'],
        correct: 0,
      },
    ],
  },
];

function simpleHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Generates a Firestore & KV safe deterministic bank key for (mediaType, title, season).
 * Strictly matches ^[a-zA-Z0-9_-]+$ and <= 128 chars.
 */
export function buildAntiCheatBankKey(
  mediaType: AntiCheatMediaType,
  title: string,
  englishTitle?: string,
  season: number = 1,
): string {
  const safeType = mediaType === 'manga' ? 'm' : 'a';
  const safeSeason = Math.max(1, Math.min(99, Number(season || 1) || 1));
  const raw = String(englishTitle || title || '')
    .toLowerCase()
    .trim();
  const slug = raw
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const hash = simpleHash(`${safeType}|${raw}|${String(title || '').toLowerCase().trim()}`).toString(36);
  return `${safeType}_${slug || 'work'}_${hash}_s${safeSeason}`.slice(0, 120);
}

/**
 * Strips the correct answer index before sending questions from the server/Worker to the client.
 */
export function stripQuestionAnswer(
  q: AntiCheatQuestion,
  bankKey: string,
): AntiCheatQuestion {
  return {
    id: q.id,
    question: q.question,
    options: [...q.options],
    verifyOnServer: true,
    bankKey,
    difficulty: q.difficulty || 'hard',
  };
}

/**
 * Fisher-Yates shuffle that keeps track of the exact new index of the correct option.
 */
export function shuffleQuestionOptions(q: {
  id?: string;
  question: string;
  options: string[];
  correct: number;
  difficulty?: 'medium' | 'hard';
  hint?: string;
}): AntiCheatQuestion {
  const safeOpts = Array.isArray(q.options) ? q.options.map((o) => String(o || '').trim()).filter(Boolean) : [];
  if (safeOpts.length < 2) {
    return {
      id: q.id || `q_${simpleHash(q.question)}`,
      question: String(q.question || '').trim(),
      options: safeOpts,
      correct: 0,
      difficulty: q.difficulty || 'medium',
      hint: q.hint,
    };
  }
  const safeCorrect = Math.max(0, Math.min(safeOpts.length - 1, Number(q.correct) || 0));
  const tagged = safeOpts.map((text, idx) => ({ text, isCorrect: idx === safeCorrect }));

  for (let i = tagged.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }

  const newCorrect = tagged.findIndex((t) => t.isCorrect);
  return {
    id: q.id || `q_${simpleHash(q.question)}_${newCorrect}`,
    question: String(q.question || '').trim(),
    options: tagged.map((t) => t.text),
    correct: newCorrect >= 0 ? newCorrect : 0,
    difficulty: q.difficulty || 'medium',
    hint: q.hint,
  };
}

const PLAUSIBLE_ANIME_CHARACTER_NAMES = [
  'كايتو شينوميا',
  'رين تاكاهاشي',
  'هاروكا ساكوراي',
  'أكيرا ميزونو',
  'سوما فوكودا',
  'هينا كوروي',
  'يوتا هاسيغاوا',
  'أيامي فوجيموتو',
  'كازوما ناروسي',
  'ميراي إيتو',
  'تاكوما سايغوسا',
  'ناو واتانابي',
];

const PLAUSIBLE_OUTCOMES_BY_GENRE: Array<{ key: string[]; correct: string; distractors: string[] }> = [
  {
    key: ['أكشن', 'action', 'مغامرة', 'adventure', 'خيال', 'fantasy', 'شونين', 'shounen'],
    correct: 'حسم المواجهة الفاصلة في الذروة الأخيرة وتغيّر موازين القوى بين الأبطال والخصوم',
    distractors: [
      'إيقاف الصراع مبكراً بتحالف دائم غير مشروط بين جميع الفصائل منذ المنتصف',
      'تبدّل البطل الرئيسي بشخصية ثانوية غابت عن النصف الأول بالكامل',
      'انتهاء الموسم دون أي مواجهة حاسمة أو كشف لأهداف الخصم الرئيسي',
    ],
  },
  {
    key: ['غموض', 'mystery', 'إثارة', 'thriller', 'نفسي', 'psychological'],
    correct: 'كشف الدافع الحقيقي والهوية المخفية وراء سلسلة الأحداث في الفصل الأخير',
    distractors: [
      'ثبوت أن جميع الأدلة السابقة كانت مجرد مصادفة طبيعية لا علاقة لأحد بها',
      'تنازل المحقق الرئيسي عن القضية قبل بلوغ النصف الثاني من العمل',
      'إلغاء جميع الألغاز الفرعية دون ربطها بالحبكة الرئيسية',
    ],
  },
  {
    key: ['رومانسي', 'romance', 'دراما', 'drama', 'مدرسي', 'slice of life', 'شريحة'],
    correct: 'مواجهة الشخصيات لمشاعرها المؤجلة واتخاذ قرار حاسم يحدد مسار علاقتها',
    distractors: [
      'تحوّل القصة في الحلقات الأخيرة إلى صراع خيال علمي خارج كوكب الأرض',
      'انفصال جميع الشخصيات الرئيسية عن القصة دون أي حوار ختامي',
      'إعادة سرد أحداث الحلقة الأولى حرفياً دون أي تطور في الشخصيات',
    ],
  },
];

function sanitizeTitleForMatch(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/['’"`]/g, "'")
    .replace(/[:\-–—_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildLocalAntiCheatQuestions(req: AntiCheatQuizRequest): AntiCheatQuestion[] {
  const mediaType: AntiCheatMediaType = req.mediaType === 'manga' ? 'manga' : 'anime';
  const seasonNum = Math.max(1, Number(req.season || 1) || 1);
  const totalCount = Math.max(1, Number(req.totalCount || (mediaType === 'manga' ? 20 : 12)) || 12);
  const unitLabel = mediaType === 'manga' ? 'فصل' : 'حلقة';
  const workLabel = mediaType === 'manga' ? 'العمل' : 'الأنمي';
  const haystack = sanitizeTitleForMatch(`${req.title || ''} ${req.englishTitle || ''}`);

  const matches = CURATED_ANTI_CHEAT_BANK.filter((entry) => {
    const typeOk = !entry.mediaType || entry.mediaType === 'both' || entry.mediaType === mediaType;
    if (!typeOk) return false;
    return entry.match.some((m) => haystack.includes(sanitizeTitleForMatch(m)));
  });

  if (matches.length > 0) {
    // Prefer exact season matches first, then general entries for the title
    const exactSeason = matches.filter((m) => m.season === seasonNum);
    const general = matches.filter((m) => !m.season);
    const chosenPool = exactSeason.length > 0
      ? [...exactSeason.flatMap((m) => m.questions), ...general.flatMap((m) => m.questions)]
      : matches.flatMap((m) => m.questions);

    // Shuffle pool order & shuffle every question's options
    const poolCopy = [...chosenPool];
    for (let i = poolCopy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [poolCopy[i], poolCopy[j]] = [poolCopy[j], poolCopy[i]];
    }

    return poolCopy.slice(0, 4).map((q, idx) =>
      shuffleQuestionOptions({
        id: `cur_${simpleHash(`${haystack}_${seasonNum}_${idx}_${q.question}`)}`,
        question: q.question,
        options: [...q.options],
        correct: q.correct,
        difficulty: 'hard',
      }),
    );
  }

  // Smart metadata-grounded fallback (zero joke options!)
  const charList = (req.characters || []).map((c) => String(c || '').trim()).filter(Boolean);
  const genresJoined = (req.genres || []).join(' ').toLowerCase();
  const seasonLabel = mediaType === 'anime' && seasonNum > 1 ? ` (الموسم ${seasonNum})` : '';
  const generated: AntiCheatQuestion[] = [];

  if (charList.length >= 2) {
    const mainPair = `${charList[0]} و ${charList[1]}`;
    const seed = simpleHash(haystack);
    const decoys: string[] = [];
    for (let i = 0; i < 6 && decoys.length < 3; i++) {
      const a = PLAUSIBLE_ANIME_CHARACTER_NAMES[(seed + i * 3) % PLAUSIBLE_ANIME_CHARACTER_NAMES.length];
      const b = PLAUSIBLE_ANIME_CHARACTER_NAMES[(seed + i * 3 + 5) % PLAUSIBLE_ANIME_CHARACTER_NAMES.length];
      if (a !== b && !charList.includes(a) && !charList.includes(b)) {
        const pair = `${a} و ${b}`;
        if (!decoys.includes(pair)) decoys.push(pair);
      }
    }
    generated.push(
      shuffleQuestionOptions({
        id: `meta_chars_${seed}`,
        question: `للتحقق من إتمامك ${workLabel} "${req.title}"${seasonLabel} (${totalCount} ${unitLabel}): أي ثنائي من الشخصيات التالية كان محورياً في تصاعد الأحداث وحسم ذروتها؟`,
        options: [mainPair, ...decoys.slice(0, 3)],
        correct: 0,
        difficulty: 'medium',
      }),
    );
  }

  const matchedGenre = PLAUSIBLE_OUTCOMES_BY_GENRE.find((g) => g.key.some((k) => genresJoined.includes(k)))
    || PLAUSIBLE_OUTCOMES_BY_GENRE[0];

  generated.push(
    shuffleQuestionOptions({
      id: `meta_outcome_${simpleHash(haystack)}`,
      question: `ضمن التحقق من إكمال "${req.title}"${seasonLabel} حتى نهاية الـ ${totalCount} ${unitLabel}: أي وصف هو الأقرب لتطور الذروة الختامية في هذا ${workLabel}؟`,
      options: [matchedGenre.correct, ...matchedGenre.distractors],
      correct: 0,
      difficulty: 'medium',
    }),
  );

  // Add a count-range sanity question so 2-question checks always have variety
  const lowRange = Math.max(1, totalCount - Math.max(6, Math.round(totalCount * 0.45)));
  const highRange = totalCount + Math.max(8, Math.round(totalCount * 0.55));
  const higherRange = totalCount + Math.max(24, Math.round(totalCount * 1.1));
  const exactBucket = totalCount <= 13
    ? `قرابة ${totalCount} ${unitLabel} (موسم قصير مكتمل)`
    : `نحو ${totalCount} ${unitLabel}`;

  if (totalCount >= 4) {
    generated.push(
      shuffleQuestionOptions({
        id: `meta_count_${simpleHash(haystack)}`,
        question: `كم تقريباً يبلغ عدد الـ ${unitLabel === 'فصل' ? 'فصول' : 'حلقات'} التي يتكون منها "${req.title}"${seasonLabel} حتى نهايته؟`,
        options: [
          exactBucket,
          totalCount > 12 ? `حوالي ${lowRange} ${unitLabel} فقط` : `أكثر من ${higherRange} ${unitLabel}`,
          `نحو ${highRange} ${unitLabel}`,
          `حوالي ${higherRange + 15} ${unitLabel}`,
        ],
        correct: 0,
        difficulty: 'medium',
      }),
    );
  }

  return generated;
}

// ============================================================================
// Persistent Anti-Cheat Strikes, Lockouts, Verification Tokens & Rate Guards
// ============================================================================

const LOCK_STORAGE_PREFIX = 'otaku_ac_lock_v2:';
const TOKEN_STORAGE_PREFIX = 'otaku_ac_pass_v2:';
const ACTION_COOLDOWN_PREFIX = 'otaku_ac_cd_v2:';
const LOCK_DURATIONS_MS = [30_000, 120_000, 300_000, 900_000]; // 30s -> 2m -> 5m -> 15m
const STRIKES_PER_LOCK = 3;
const PASS_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 min

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function buildScopeKey(userId: string, mediaType: AntiCheatMediaType, mediaId: string): string {
  return `${userId || 'guest'}:${mediaType}:${mediaId}`;
}

export function getAntiCheatLockStatus(
  userId: string,
  mediaType: AntiCheatMediaType,
  mediaId: string,
): AntiCheatLockStatus {
  const key = LOCK_STORAGE_PREFIX + buildScopeKey(userId, mediaType, mediaId);
  const record = safeReadJson<{ strikes: number; lockLevel: number; lockedUntil: number }>(key, {
    strikes: 0,
    lockLevel: 0,
    lockedUntil: 0,
  });
  const remainingMs = Math.max(0, Number(record.lockedUntil || 0) - Date.now());
  return {
    locked: remainingMs > 0,
    remainingMs,
    strikes: Number(record.strikes || 0),
    lockLevel: Number(record.lockLevel || 0),
    lockedUntil: Number(record.lockedUntil || 0),
  };
}

export function recordAntiCheatFailure(
  userId: string,
  mediaType: AntiCheatMediaType,
  mediaId: string,
): AntiCheatLockStatus {
  const key = LOCK_STORAGE_PREFIX + buildScopeKey(userId, mediaType, mediaId);
  const prev = safeReadJson<{ strikes: number; lockLevel: number; lockedUntil: number }>(key, {
    strikes: 0,
    lockLevel: 0,
    lockedUntil: 0,
  });

  const strikes = Number(prev.strikes || 0) + 1;
  let lockLevel = Number(prev.lockLevel || 0);
  let lockedUntil = Number(prev.lockedUntil || 0);

  if (strikes % STRIKES_PER_LOCK === 0) {
    const duration = LOCK_DURATIONS_MS[Math.min(lockLevel, LOCK_DURATIONS_MS.length - 1)];
    lockedUntil = Date.now() + duration;
    lockLevel = Math.min(lockLevel + 1, LOCK_DURATIONS_MS.length);
  }

  safeWriteJson(key, { strikes, lockLevel, lockedUntil });
  const remainingMs = Math.max(0, lockedUntil - Date.now());
  return {
    locked: remainingMs > 0,
    remainingMs,
    strikes,
    lockLevel,
    lockedUntil,
  };
}

export function recordAntiCheatSuccess(
  userId: string,
  mediaType: AntiCheatMediaType,
  mediaId: string,
): void {
  const scope = buildScopeKey(userId, mediaType, mediaId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LOCK_STORAGE_PREFIX + scope);
    }
  } catch {}
  safeWriteJson(TOKEN_STORAGE_PREFIX + scope, {
    verifiedAt: Date.now(),
    expiresAt: Date.now() + PASS_TOKEN_TTL_MS,
  });
}

export function consumeVerifiedCompletionToken(
  userId: string,
  mediaType: AntiCheatMediaType,
  mediaId: string,
): boolean {
  const key = TOKEN_STORAGE_PREFIX + buildScopeKey(userId, mediaType, mediaId);
  const rec = safeReadJson<{ verifiedAt: number; expiresAt: number } | null>(key, null);
  if (!rec || Date.now() > Number(rec.expiresAt || 0)) return false;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {}
  return true;
}

/**
 * Anti-farming cooldown guard for episode watch, chapter read, AI games, and interactions.
 * Returns { allowed: true } if cooldown has elapsed, or { allowed: false, waitMs }.
 */
export function checkActionCooldown(
  actionKey: string,
  minIntervalMs: number,
): { allowed: boolean; waitMs: number } {
  const storageKey = ACTION_COOLDOWN_PREFIX + actionKey;
  const lastAt = Number(safeReadJson<number>(storageKey, 0) || 0);
  const elapsed = Date.now() - lastAt;
  if (lastAt > 0 && elapsed < minIntervalMs) {
    return { allowed: false, waitMs: minIntervalMs - elapsed };
  }
  return { allowed: true, waitMs: 0 };
}

export function recordActionTimestamp(actionKey: string): void {
  safeWriteJson(ACTION_COOLDOWN_PREFIX + actionKey, Date.now());
}

/**
 * Daily XP-earning sanity cap for social interactions (comments / ratings / likes / chat).
 */
export function consumeDailyInteractionXpQuota(
  userId: string,
  type: 'comment' | 'rating' | 'chat' | 'like' | 'recommendation',
): boolean {
  if (type === 'recommendation' || type === 'like') return true;
  const caps: Record<'comment' | 'rating' | 'chat', number> = {
    comment: 12,
    rating: 15,
    chat: 20,
  };
  const day = new Date().toISOString().slice(0, 10);
  const key = `otaku_ac_iq_v2:${userId}:${day}:${type}`;
  const used = Number(safeReadJson<number>(key, 0) || 0);
  if (used >= caps[type]) return false;
  safeWriteJson(key, used + 1);
  return true;
}

/** Minimum active viewing time (seconds) before an episode awards XP/coins. */
export const MIN_EPISODE_WATCH_REWARD_SECONDS = 45;

/** Minimum active reading time (seconds) for a manga chapter based on page count. */
export function getMinChapterReadRewardSeconds(totalPages: number): number {
  const pages = Math.max(1, Number(totalPages) || 1);
  return Math.max(12, Math.min(45, Math.round(pages * 1.8)));
}

/** Format remaining lockout milliseconds as MM:SS in Western digits. */
export function formatCooldownMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Required question count based on work length (harder for longer completed works). */
export function getRequiredAntiCheatQuestionCount(totalCount?: number | null): number {
  const n = Number(totalCount || 0);
  if (n > 0 && n <= 4) return 1;
  return 2;
}
