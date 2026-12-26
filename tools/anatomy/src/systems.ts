/** The systems a visitor can put in focus, in the order of the buttons. */
export const systems = [
  'muscular', 'skeletal', 'cardiovascular', 'respiratory', 'digestive', 'urinary', 'nervous',
  'endocrine', 'reproductive',
] as const;
export type System = (typeof systems)[number];
export type Place = {
  system: System;
  /** The name a visitor reads. */
  label: string;
  /** The color family of the scene. */
  tone: string;
  /** The training group of a muscle (005/FR-028), or the region that is in none. */
  group?: string;
};

type Rule = readonly [RegExp, string, string?];

const muscles: readonly Rule[] = [
  [/pectoralis major/u, 'Peitoral maior', 'chest'],
  [/pectoralis minor|subclavius/u, 'Peitoral menor', 'chest'],
  [/serratus anterior/u, 'Serrátil anterior', 'chest'],
  [/of (left |right )?deltoid/u, 'Deltoide', 'shoulders'],
  [/supraspinatus/u, 'Supraespinal', 'shoulders'],
  [/of (left |right )?trapezius/u, 'Trapézio', 'back'],
  [/rhomboid|levator scapulae/u, 'Romboides', 'back'],
  [/infraspinatus|teres|subscapularis/u, 'Manguito e redondos', 'back'],
  [/spinalis|longissimus|iliocostalis|semispinalis|splenius|serratus posterior|rotator|intertransversari|levatores|interspinal/u, 'Eretores da espinha', 'back'],
  [/biceps brachii|brachialis|coracobrachialis/u, 'Bíceps e braquial', 'arms'],
  [/triceps brachii|anconeus/u, 'Tríceps', 'arms'],
  [/brachioradialis|carpi|palmaris|pronator|supinator|(flexor|extensor) (digitorum (superf|prof)|digitorum$|digiti minimi$|indicis|pollicis longus)|extensor (pollicis|digitorum$|digiti|indicis)|abductor pollicis longus/u, 'Antebraço', 'arms'],
  [/external oblique/u, 'Oblíquo externo', 'core'],
  [/gluteus/u, 'Glúteos', 'glutes'],
  [/tensor fasciae|piriformis|gemellus|obturator|quadratus femoris/u, 'Rotadores do quadril',
    'glutes'],
  [/rectus femoris|vastus/u, 'Quadríceps', 'legs'],
  [/sartorius/u, 'Sartório', 'legs'],
  [/adductor (brevis|longus|magnus|minimus)|gracilis|pectineus/u, 'Adutores', 'legs'],
  [/biceps femoris|semimembranosus|semitendinosus/u, 'Posteriores da coxa', 'legs'],
  [/gastrocnemius|soleus|plantaris$/u, 'Panturrilha', 'legs'],
  [/tibialis|fibularis|popliteus|(flexor|extensor) (hallucis longus|digitorum longus)/u, 'Perna',
    'legs'],
  [/psoas|iliacus/u, 'Iliopsoas', 'other'],
  [/intercostal muscle|transversus thoracis/u, 'Intercostais', 'other'],
  [/sternocleidomastoid/u, 'Esternocleidomastóideo', 'other'],
  [/platysma|scalenus|hyoid$|thyroid$|digastric|longus (colli|capitis)|rectus capitis|obliquus capitis|pharyng|genioglossus|hyoglossus|intermediate tendon/u, 'Pescoço', 'other'],
  [/(superior|inferior|lateral|medial) rectus|(superior|inferior) oblique|levator palpebrae/u,
    'Músculos do olho', 'other'],
  [/levator ani|coccygeus|pubo|iliococc|anal sphincter/u, 'Assoalho pélvico', 'other'],
  [/lumbrical|interosse(i|ous of)|abductor|opponens|flexor|adductor (pollicis|hallucis)|extensor hallucis brevis|digiti minimi/u, 'Mãos e pés', 'other'],
];
const tendons: readonly Rule[] = [
  [/iliotibial tract/u, 'Trato iliotibial'],
  [/calcaneal tendon/u, 'Tendão de Aquiles'],
  [/linea alba/u, 'Linha alba'],
  [/flexor retinaculum|interosseous membrane|plantar ligament/u, 'Ligamentos'],
];
const bones: readonly Rule[] = [
  [/tooth/u, 'Dentes'],
  [/frontal bone|parietal bone|occipital bone|temporal bone|sphenoid bone|ethmoid|maxilla|zygomatic|nasal bone|lacrimal bone|palatine bone|vomer|nasal concha/u, 'Crânio'],
  [/mandible/u, 'Mandíbula'],
  [/hyoid bone/u, 'Osso hioide'],
  [/vertebra|^atlas$|^axis$|sacrum/u, 'Coluna'],
  [/\brib\b/u, 'Costelas'],
  [/sternum|manubrium|xiphoid/u, 'Esterno'],
  [/clavicle/u, 'Clavícula'],
  [/scapula$/u, 'Escápula'],
  [/humerus/u, 'Úmero'],
  [/radius|ulna$/u, 'Rádio e ulna'],
  [/hip bone/u, 'Bacia'],
  [/femur/u, 'Fêmur'],
  [/patella/u, 'Patela'],
  [/tibia$|fibula$/u, 'Tíbia e fíbula'],
  [/phalanx of (left |right )?(thumb|(index|middle|ring|little) finger)|metacarpal bone|capitate|hamate|lunate|pisiform|scaphoid|trapezium|trapezoid|triquetral/u, 'Ossos da mão'],
  [/phalanx of .* toe|metatarsal bone|calcaneus|talus|cuboid|cuneiform bone|navicular|sesamoid/u,
    'Ossos do pé'],
];
const cartilages: readonly Rule[] = [
  [/costal cartilage/u, 'Cartilagens costais'],
  [/intervertebral disk/u, 'Discos da coluna'],
];
const airway: readonly Rule[] = [
  [/epiglott|cricoid|thyroid cartilage|arytenoid cartilage|corniculate|cuneiform cartilage|thyrohyoid|cricothyroid lig|conus elasticus/u, 'Laringe'],
  [/^trachea/u, 'Traqueia'],
  [/bronch(ial tree|us)/u, 'Brônquios'],
];
const gut: readonly Rule[] = [
  [/hepatovenous segment|lobe of liver/u, 'Fígado', 'liver'],
  [/gallbladder|cystic duct|hepatic duct|biliary tree|duct of caudate/u,
    'Vesícula e vias biliares', 'bile'],
  [/^esophagus/u, 'Esôfago', 'gullet'],
  [/^stomach/u, 'Estômago', 'stomach'],
  [/pancrea(s|tic duct)/u, 'Pâncreas', 'pancreas'],
  [/duodenum|jejunum|ileum/u, 'Intestino delgado', 'small'],
  [/colon$|^appendix|ileocecal|^rectum|taenia/u, 'Intestino grosso', 'large'],
  [/^tongue/u, 'Língua', 'gullet'],
  [/submandibular gland|sublingual gland/u, 'Glândulas salivares', 'pancreas'],
];
const brain: readonly Rule[] = [
  [/gyrus|occipital lobe|parietal lobule|insula$|white matter/u, 'Cérebro', 'brain'],
  [/cerebellum$/u, 'Cerebelo', 'cerebellum'],
  [/pons$|medulla oblongata|midbrain$|colliculus$/u, 'Tronco cerebral', 'stem'],
  [/central canal of spinal cord/u, 'Canal da medula', 'stem'],
  [/nerve|optic (chiasm|tract)|ciliary ganglion/u, 'Nervos cranianos', 'nerve'],
];
const male: readonly Rule[] = [
  [/testis/u, 'Testículos', 'testis'],
  [/epididymis|deferent duct/u, 'Epidídimo e ducto deferente', 'duct'],
  [/seminal vesicle/u, 'Vesículas seminais', 'duct'],
  [/^prostate/u, 'Próstata', 'prostate'],
  [/of penis$|^glans penis/u, 'Pênis', 'penis'],
];
const glands: readonly Rule[] = [
  [/pituitary/u, 'Hipófise', 'gland'],
  [/pineal/u, 'Pineal', 'gland'],
  [/hypothalamus$/u, 'Hipotálamo', 'gland'],
  [/thymus/u, 'Timo', 'thymus'],
  [/adrenal gland/u, 'Suprarrenais', 'adrenal'],
];
const outOfVessels = /of (left |right )?(ventricle|heart)|hair|valve|leaflet|cusp|papillary|pancreatic duct/u;

const found = (rules: readonly Rule[], name: string) => rules.find(([shape]) => shape.test(name));

/** Parts the atlas gives no name, by file: the ones on the right side beside a named left one. */
export const unnamed: Readonly<Record<string, string>> = {
  'FJ1450.obj': 'Right external anal sphincter',
  'FJ1451.obj': 'Right external intercostal muscle',
  'FJ1454.obj': 'Right internal intercostal muscle',
  'FJ1455.obj': 'Right innermost intercostal muscle',
  'FJ1465.obj': 'Right coccygeus',
  'FJ1525.obj': 'Right spinalis',
  'FJ1543.obj': 'Right interspinales cervicis',
  'FJ1547.obj': 'Right lateral lumbar intertransversarius',
  'FJ1548.obj': 'Right medial lumbar intertransversarius',
  'FJ1549.obj': 'Right anterior cervical intertransversarii',
  'FJ1550.obj': 'Right interspinales lumborum',
  'FJ1552.obj': 'Right interspinales cervicis',
  'FJ1553.obj': 'Right posterior cervical intertransversarii',
};

/** Where one part of the atlas belongs; a part no system shows gives an empty list. */
export function placesOf(part: string): Place[] {
  const name = part.toLowerCase();
  const list: Place[] = [];
  const add = (system: System, rule: Rule | undefined, tone?: string) => {
    if (rule) list.push({ system, label: rule[1], tone: tone ?? rule[2]! });
  };
  if (/wall of (left |right )?(atrium|ventricle)|wall of ventricle/u.test(name)) {
    return [{ system: 'cardiovascular', label: 'Coração', tone: 'heart' }];
  }
  if (/coronary|cardiac vein|interventricular (branch|vein|artery)|marginal vein|posterior vein of/u.test(name) && !/colon/u.test(name)) {
    return [{
      system: 'cardiovascular',
      label: 'Vasos do coração',
      tone: /vein|sinus/u.test(name)
        ? 'vein' : 'artery',
    }];
  }
  if (/arter|aort|celiac trunk|(thyrocervical|costocervical) trunk|plantar arch|palmar arch/u.test(name) && !outOfVessels.test(name)) {
    return [{ system: 'cardiovascular', label: 'Artérias', tone: 'artery' }];
  }
  if (/pulmonary trunk/u.test(name)) {
    return [{
      system: 'cardiovascular',
      label: 'Artérias',
      tone: 'vein',
    }];
  }
  if (/\bvein|vena cava|venous (arch|network)/u.test(name) && !outOfVessels.test(name)) {
    return [{ system: 'cardiovascular', label: 'Veias', tone: 'vein' }];
  }
  add('skeletal', found(bones, name), 'bone');
  add('skeletal', found(cartilages, name), 'cartilage');
  if (list.length > 0) return list;
  add('respiratory', found(airway, name), 'airway');
  if (name === 'diaphragm') {
    return [{
      system: 'respiratory',
      label: 'Diafragma',
      tone: 'diaphragm',
    }];
  }
  if (list.length > 0) return list;
  add('digestive', found(gut, name));
  if (/pancreas/u.test(name)) add('endocrine', [/./u, 'Pâncreas', 'pancreas']);
  if (/kidney$/u.test(name)) add('urinary', [/./u, 'Rins', 'kidney']);
  if (/ureter$/u.test(name)) add('urinary', [/./u, 'Ureteres', 'duct']);
  if (/urinary bladder/u.test(name)) add('urinary', [/./u, 'Bexiga', 'bladder']);
  if (/^urethra/u.test(name)) add('urinary', [/./u, 'Uretra', 'duct']);
  if (/sclera|^(left |right )?iris/u.test(name)) {
    const rule: Rule = [/./u, 'Olhos', name.includes('iris') ? 'iris' : 'eye'];
    add('nervous', rule);
    return [...list, { ...list[0]!, system: 'muscular', group: 'other' }];
  }
  add('nervous', found(brain, name));
  add('endocrine', found(glands, name));
  add('reproductive', found(male, name));
  if (/testis/u.test(name)) add('endocrine', [/./u, 'Testículos', 'testis']);
  if (list.length > 0) return list;
  const tendon = found(tendons, name);
  if (tendon) {
    return [{
      system: 'muscular', label: tendon[1], tone: 'tendon', group: 'other',
    }];
  }
  const muscle = found(muscles, name);
  return muscle ? [{
    system: 'muscular', label: muscle[1], tone: 'muscle', group: muscle[2]!,
  }] : [];
}

/** The lobe of the lung a vessel or a bronchus of the atlas runs in. */
export function lobeOf(part: string): string | null {
  const name = part.toLowerCase();
  if (!/segmental|lingular/u.test(name) || /hepatic|portal|biliary|renal/u.test(name)) return null;
  const side = name.includes('left') ? 'left' : 'right';
  if (/basal|superior segmental/u.test(name)) return `${side} lower`;
  if (name.includes('lingular')) return 'left upper';
  if (/(lateral|medial) segmental/u.test(name)) return 'right middle';
  return `${side} upper`;
}
