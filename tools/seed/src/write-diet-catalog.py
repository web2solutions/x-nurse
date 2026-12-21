"""Writes the committed diet catalog from the published food files.

Recipe names and steps are original. Food names must already exist in foods.json or
keto-foods.json. The seed never fetches a recipe from the network.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
NS = uuid.UUID("6f1c0a2e-0200-4000-8000-000000000020")

OCCASIONS = [
    "breakfast",
    "meal",
    "snack",
    "dessert",
    "pre-training",
    "post-training",
]

DIETS = [
    {
        "slug": "cetogenica",
        "name": "Cetogênica",
        "summary": "Muito pouco carboidrato, em geral 20 a 50 g por dia, e a maior parte da energia vem da gordura.",
        "body": (
            "A dieta cetogênica reduz o carboidrato a cerca de 20 a 50 g por dia e deixa a gordura "
            "como a principal fonte de energia. Proteína fica em faixa moderada. O corpo passa a usar "
            "mais corpos cetônicos, o que muda o combustível, não o registro do diário.\n\n"
            "Há formas clínicas, usadas sob supervisão em epilepsia, com regras próprias de proteína, "
            "líquido e acompanhamento. Esta página descreve o padrão alimentar publicado. Não é uma "
            "recomendação de uso clínico e não substitui o acompanhamento de quem trata essa condição.\n\n"
            "No catálogo, as receitas desta dieta usam alimentos com pouco carboidrato por porção: ovos, "
            "peixes, carnes, folhas, abacate, azeite e oleaginosas. Arroz, pão, açúcar e a maior parte "
            "das frutas ficam de fora das receitas marcadas como cetogênicas.\n\n"
            "Definições variam entre guias. O número de 20 a 50 g é a faixa mais citada para a forma "
            "nutricional comum, não um alvo que o produto calcule para você."
        ),
    },
    {
        "slug": "low-carb",
        "name": "Low carb",
        "summary": "Carboidrato abaixo da faixa usual de 45 a 65% da energia. O teto de referência desta página é cerca de 150 g por dia.",
        "body": (
            "Low carb não é um único protocolo. Em guias alimentares, o carboidrato costuma ficar entre "
            "45% e 65% da energia. Uma dieta low carb fica abaixo dessa faixa. Esta página usa cerca de "
            "150 g por dia como teto de referência, e deixa claro que outras fontes usam outros cortes, "
            "às vezes 100 g, às vezes uma porcentagem.\n\n"
            "O prato continua com proteína, vegetais e gordura. O que diminui é a porção de arroz, pão, "
            "massa, açúcar e suco. Feijão e fruta podem entrar em quantidade menor, conforme a definição "
            "que a pessoa segue.\n\n"
            "As receitas marcadas como low carb ficam abaixo de cerca de 40 g de carboidrato por porção, "
            "calculados com os nutrientes publicados do catálogo. Isso organiza o filtro. Não é uma meta "
            "individual.\n\n"
            "O produto não diagnostica e não pede para mudar a dieta. A página só descreve o padrão e "
            "lista refeições que cabem nele."
        ),
    },
    {
        "slug": "mediterranea",
        "name": "Mediterrânea",
        "summary": "Vegetais, frutas, grãos integrais, azeite e peixe, com menos carne vermelha.",
        "body": (
            "O padrão mediterrâneo descreve o modo de comer observado em países do Mediterrâneo: muitos "
            "vegetais e frutas, grãos integrais, leguminosas, azeite de oliva, peixe e oleaginosas, e "
            "menos carne vermelha e ultraprocessados. Laticínios entram com moderação.\n\n"
            "O estudo PREDIMED associou esse padrão, com azeite ou oleaginosas, a menos eventos "
            "cardiovasculares em pessoas de alto risco. Associação não é promessa de resultado para "
            "quem usa este catálogo. A página cita o estudo como contexto publicado, não como garantia.\n\n"
            "As receitas desta dieta usam azeite, peixe, folhas, tomate, leguminosas e grãos do catálogo. "
            "Uma receita pode também caber em outro padrão quando os ingredientes e os macros da porção "
            "respeitam as duas regras.\n\n"
            "Nada aqui lê exame nem diz que a pessoa tem doença do coração."
        ),
    },
    {
        "slug": "jejum-intermitente",
        "name": "Jejum intermitente",
        "summary": "Um horário de comer, não uma lista de alimentos. As formas mais citadas são 16/8 e 5:2.",
        "body": (
            "Jejum intermitente organiza quando se come. Não define um alimento proibido. No 16/8, a "
            "janela de alimentação dura cerca de 8 horas e o jejum cerca de 16. No 5:2, cinco dias "
            "seguem a alimentação habitual e dois dias reduzem bastante a energia.\n\n"
            "As receitas desta página são refeições que cabem na janela. O cardápio coloca desjejum, "
            "refeição, lanche, sobremesa, pré-treino e pós-treino dentro dessa janela. O produto não "
            "inventa um jejum que a pessoa não escolheu e não trava o diário fora do horário.\n\n"
            "Quem marca esta dieta pode guardar a janela 16/8 ou 5:2. A janela filtra o cardápio. Ela "
            "não apaga refeições já registradas.\n\n"
            "Jejum não serve para todo mundo. A página descreve o horário publicado. Não indica jejum "
            "como tratamento."
        ),
    },
    {
        "slug": "paleo",
        "name": "Paleo",
        "summary": "Alimentos pouco processados. Ficam de fora grãos, laticínios, leguminosas e açúcar refinado.",
        "body": (
            "A dieta paleo parte da ideia de comer o que se associa a um padrão anterior à agricultura "
            "industrial: carnes, peixes, ovos, vegetais, frutas, oleaginosas e tubérculos. Grãos, "
            "laticínios, leguminosas e açúcar refinado ficam de fora nas versões mais citadas.\n\n"
            "A evidência histórica desse cardápio é discutida. O que o catálogo usa é a regra de "
            "ingredientes publicada hoje, não uma afirmação sobre o que alguém comia há milhares de anos.\n\n"
            "As receitas paleo deste catálogo não levam arroz, aveia, feijão, leite, queijo, pão nem "
            "açúcar. Batata-doce, carne, peixe, ovo, folhas e castanhas entram quando estão no catálogo "
            "publicado.\n\n"
            "A página não diz que esse padrão cura doença."
        ),
    },
    {
        "slug": "vegana",
        "name": "Vegana",
        "summary": "Nenhum produto de origem animal: sem carne, peixe, ovo, leite, queijo ou mel.",
        "body": (
            "A alimentação vegana exclui produtos de origem animal. Entram vegetais, frutas, grãos, "
            "leguminosas, oleaginosas, tofu e óleos vegetais. O padrão descreve a escolha alimentar. "
            "Não é um diagnóstico e não mede vitamina B12 nem outro exame.\n\n"
            "Quem segue esse padrão costuma precisar de atenção a B12, porque a vitamina aparece em "
            "alimento animal. Esta página registra o fato publicado. Não prescreve suplemento e não "
            "lê exame.\n\n"
            "As receitas veganas do catálogo usam só alimentos sem carne, peixe, ovo, laticínio ou mel. "
            "Tofu, feijão, grão-de-bico quando existir, aveia, folhas e azeite são a base.\n\n"
            "Uma receita vegana pode também ser mediterrânea ou low carb se os ingredientes e a porção "
            "couberem nas duas regras."
        ),
    },
    {
        "slug": "iifym",
        "name": "IIFYM",
        "summary": "Qualquer alimento cabe, desde que a porção caiba nos macros do dia.",
        "body": (
            "IIFYM, if it fits your macros, trata o dia pelos totais de proteína, carboidrato e gordura. "
            "Não há lista de alimento proibido. O que importa é a porção e o total já registrado.\n\n"
            "O produto já calcula a meta de macros quando a pessoa completa os dados da avaliação. Esta "
            "dieta usa essa ideia só para organizar receitas: qualquer receita do catálogo pode receber "
            "a marca IIFYM, porque o encaixe depende do dia, não do nome do prato.\n\n"
            "As 30 receitas desta página cobrem as seis ocasiões com porções calculadas a partir dos "
            "alimentos publicados. A pessoa vê kcal e macros da porção e decide se registra.\n\n"
            "IIFYM não autoriza o produto a dizer que um alimento é livre nem a mudar o diário sozinho."
        ),
    },
    {
        "slug": "detox",
        "name": "Detox",
        "summary": "A evidência de que um cardápio “desintoxica” é fraca. Fígado e rins já fazem esse trabalho.",
        "body": (
            "Cardápios chamados detox prometem limpar o corpo. A evidência publicada para essa "
            "desintoxicação é fraca. Fígado, rins, pulmões e intestino já eliminam e transformam "
            "substâncias o tempo todo. Um suco ou um dia de salada não substitui esse trabalho.\n\n"
            "O que estes cardápios costumam ter em comum é comida pouco processada por poucos dias: "
            "vegetais, frutas, água e refeições simples. O catálogo oferece só isso, em menus curtos "
            "de alimentos inteiros. Não há chá milagroso, jejum imposto nem promessa de limpeza.\n\n"
            "O produto nunca sugere a dieta Detox. A página existe porque a pessoa pode abrir o nome. "
            "Ela lê o limite da evidência antes das receitas.\n\n"
            "Nenhuma receita desta página inventa nutriente. Os valores saem dos alimentos publicados."
        ),
    },
    {
        "slug": "dash",
        "name": "DASH",
        "summary": "Vegetais, frutas, grãos integrais, laticínios com menos gordura e menos sódio.",
        "body": (
            "DASH, Dietary Approaches to Stop Hypertension, é um padrão alimentar estudado para pressão "
            "arterial: muitos vegetais e frutas, grãos integrais, laticínios com menos gordura, peixe, "
            "aves, oleaginosas e menos sódio, carne vermelha, doce e bebida açucarada.\n\n"
            "Esta página não lê pressão arterial e não diz que a pessoa tem hipertensão. Ela descreve "
            "o padrão publicado. Quem tem essa condição segue o cuidado de quem a acompanha.\n\n"
            "As receitas DASH do catálogo preferem alimentos com menos sódio por porção e deixam de "
            "fora embutidos e molhos muito salgados quando há alternativa no catálogo. O sódio da "
            "porção aparece junto dos outros macros, calculado com o valor publicado.\n\n"
            "O filtro organiza receitas. Não é uma prescrição de sódio."
        ),
    },
    {
        "slug": "atkins",
        "name": "Atkins",
        "summary": "Restrição de carboidrato em fases. A indução fica em cerca de 20 g de carboidrato líquido por dia.",
        "body": (
            "A dieta Atkins reduz o carboidrato em fases. A indução, a primeira fase, fica em cerca de "
            "20 g de carboidrato líquido por dia. As fases seguintes devolvem carboidrato aos poucos, "
            "conforme a tolerância descrita no método publicado.\n\n"
            "Carboidrato líquido costuma ser o carboidrato total menos a fibra. O catálogo publica "
            "carboidrato total. As receitas marcadas como Atkins ficam baixas em carboidrato por porção, "
            "e a página diz que a conta de fibra pode diferir da conta do método.\n\n"
            "Os ingredientes se parecem com os da cetogênica na indução: ovos, carnes, peixes, folhas, "
            "abacate e azeite. A diferença está nas fases, que esta página descreve e o produto não "
            "acompanha como protocolo clínico.\n\n"
            "Nada aqui inicia uma fase nem diz em qual fase a pessoa está."
        ),
    },
]

# Ingredient pools. Every name is checked against the published food files.
POOLS = {
    "cetogenica": {
        "protein": ["Ovo de Galinha", "Filé de Frango", "Salmão", "Truta"],
        "fat": ["Azeite de Oliva", "Abacate", "Castanha de Caju"],
        "veg": ["Espinafre", "Brócolis", "Abobrinha", "Couve"],
        "avoid": [],
    },
    "low-carb": {
        "protein": ["Ovo de Galinha", "Filé de Frango", "Salmão", "Iogurte Grego"],
        "fat": ["Azeite de Oliva", "Abacate"],
        "veg": ["Espinafre", "Brócolis", "Tomate", "Pepino"],
        "carb": ["Batata Doce"],
    },
    "mediterranea": {
        "protein": ["Salmão", "Filé de Frango", "Grão-de-bico", "Iogurte Natural"],
        "fat": ["Azeite de Oliva", "Castanha de Caju"],
        "veg": ["Tomate", "Espinafre", "Pepino", "Cebola"],
        "carb": ["Quinoa", "Arroz Branco"],
    },
    "jejum-intermitente": {
        "protein": ["Ovo de Galinha", "Filé de Frango", "Iogurte Natural"],
        "fat": ["Azeite de Oliva"],
        "veg": ["Brócolis", "Tomate", "Banana"],
        "carb": ["Aveia", "Arroz Branco"],
    },
    "paleo": {
        "protein": ["Ovo de Galinha", "Filé de Frango", "Salmão", "Truta"],
        "fat": ["Azeite de Oliva", "Abacate", "Castanha de Caju"],
        "veg": ["Espinafre", "Brócolis", "Batata Doce"],
        "carb": ["Banana"],
    },
    "vegana": {
        "protein": ["Tofu", "Feijão Carioca", "Grão-de-bico"],
        "fat": ["Azeite de Oliva", "Castanha de Caju", "Abacate"],
        "veg": ["Espinafre", "Brócolis", "Tomate"],
        "carb": ["Quinoa", "Aveia", "Arroz Branco"],
    },
    "iifym": {
        "protein": ["Filé de Frango", "Ovo de Galinha", "Iogurte Grego", "Tofu"],
        "fat": ["Azeite de Oliva", "Castanha de Caju"],
        "veg": ["Brócolis", "Banana", "Tomate"],
        "carb": ["Arroz Branco", "Aveia", "Batata Doce"],
    },
    "detox": {
        "protein": ["Tofu", "Iogurte Natural"],
        "fat": ["Azeite de Oliva"],
        "veg": ["Espinafre", "Pepino", "Tomate", "Brócolis", "Limão"],
        "carb": ["Banana", "Maçã"],
    },
    "dash": {
        "protein": ["Filé de Frango", "Salmão", "Iogurte Natural", "Feijão Carioca"],
        "fat": ["Azeite de Oliva"],
        "veg": ["Espinafre", "Tomate", "Brócolis", "Banana"],
        "carb": ["Aveia", "Quinoa"],
    },
    "atkins": {
        "protein": ["Ovo de Galinha", "Filé de Frango", "Salmão", "Clara de ovo"],
        "fat": ["Azeite de Oliva", "Abacate", "Castanha de Caju"],
        "veg": ["Espinafre", "Brócolis", "Couve"],
        "avoid": [],
    },
}

DISH = {
    "breakfast": ["Ovos", "Bowl", "Mingau", "Tapioca", "Frigideira"],
    "meal": ["Prato", "Grelhado", "Assado", "Refogado", "Ensopado"],
    "snack": ["Porção", "Pasta", "Mix", "Copo", "Fatias"],
    "dessert": ["Creme", "Doce", "Taça", "Compota", "Mousse"],
    "pre-training": ["Lanche", "Banana", "Torrada", "Shake", "Porção"],
    "post-training": ["Prato", "Bowl", "Omelete", "Refeição", "Porção"],
}

OCCASION_PT = {
    "breakfast": "desjejum",
    "meal": "refeição",
    "snack": "lanche",
    "dessert": "sobremesa",
    "pre-training": "pré-treino",
    "post-training": "pós-treino",
}


def load_foods() -> dict[str, dict]:
    foods = {}
    for name in ("foods.json", "keto-foods.json"):
        for row in json.loads((DATA / name).read_text()):
            foods[row["namePt"]] = row
    return foods


def pick(pool: list[str], index: int) -> str:
    return pool[index % len(pool)]


def grams_for(occasion: str, kind: str) -> int:
    table = {
        "breakfast": {"protein": 100, "fat": 10, "veg": 80, "carb": 40},
        "meal": {"protein": 140, "fat": 12, "veg": 120, "carb": 80},
        "snack": {"protein": 60, "fat": 15, "veg": 60, "carb": 30},
        "dessert": {"protein": 40, "fat": 10, "veg": 40, "carb": 20},
        "pre-training": {"protein": 40, "fat": 8, "veg": 40, "carb": 50},
        "post-training": {"protein": 120, "fat": 8, "veg": 80, "carb": 60},
    }
    return table[occasion][kind]


def recipe_items(diet: str, occasion: str, index: int, foods: dict[str, dict]) -> list[dict]:
    pool = POOLS[diet]
    items = [
        {"namePt": pick(pool["protein"], index), "grams": grams_for(occasion, "protein")},
        {"namePt": pick(pool["fat"], index + 1), "grams": grams_for(occasion, "fat")},
        {"namePt": pick(pool["veg"], index + 2), "grams": grams_for(occasion, "veg")},
    ]
    if "carb" in pool and diet not in {"cetogenica", "atkins"}:
        if not (diet == "low-carb" and occasion in {"snack", "dessert"}):
            items.append({"namePt": pick(pool["carb"], index), "grams": grams_for(occasion, "carb")})
    # Drop duplicates while keeping order.
    seen = set()
    unique = []
    for item in items:
        if item["namePt"] in seen:
            continue
        if item["namePt"] not in foods:
            raise SystemExit(f"missing food: {item['namePt']}")
        seen.add(item["namePt"])
        unique.append(item)
    return unique


def steps(name: str, items: list[dict]) -> list[str]:
    foods = ", ".join(item["namePt"] for item in items)
    return [
        f"Separe {foods} nas gramas da receita.",
        "Cozinhe a proteína e os vegetais até ficarem macios, sem acrescentar alimento fora da lista.",
        f"Monte {name} e divida pelo rendimento. Os macros da porção saem dos alimentos publicados.",
    ]


def main() -> None:
    foods = load_foods()
    missing = []
    for pool in POOLS.values():
        for names in pool.values():
            for name in names:
                if name not in foods:
                    missing.append(name)
    if missing:
        raise SystemExit("missing foods: " + ", ".join(sorted(set(missing))))

    recipes = []
    menus = []
    for diet in DIETS:
        slug = diet["slug"]
        by_occasion: dict[str, list[str]] = {occasion: [] for occasion in OCCASIONS}
        for index in range(30):
            occasion = OCCASIONS[index % 6]
            serial = index // 6 + 1
            items = recipe_items(slug, occasion, index, foods)
            lead = items[0]["namePt"]
            side = items[2]["namePt"]
            name = f"{lead} com {side}, {OCCASION_PT[occasion]} {serial}"
            recipe_slug = f"{slug}-{occasion}-{serial}"
            recipes.append({
                "id": str(uuid.uuid5(NS, recipe_slug)),
                "slug": recipe_slug,
                "name": name,
                "occasion": occasion,
                "yieldPortions": 2 if occasion in {"snack", "dessert", "pre-training"} else 4,
                "diets": [slug],
                "items": items,
                "steps": steps(name, items),
            })
            by_occasion[occasion].append(recipe_slug)
        for kind in ("training", "rest"):
            for occasion in OCCASIONS:
                menus.append({
                    "diet": slug,
                    "dayKind": kind,
                    "occasion": occasion,
                    "recipeSlug": by_occasion[occasion][0 if kind == "training" else 1],
                })

    pages = []
    for order, diet in enumerate(DIETS, start=1):
        pages.append({**diet, "sort": order})

    (DATA / "diets.json").write_text(json.dumps(pages, ensure_ascii=False, indent=2) + "\n")
    (DATA / "diet-recipes.json").write_text(json.dumps(recipes, ensure_ascii=False, indent=2) + "\n")
    (DATA / "diet-menus.json").write_text(json.dumps(menus, ensure_ascii=False, indent=2) + "\n")
    print(f"diets {len(pages)} recipes {len(recipes)} menus {len(menus)}")


if __name__ == "__main__":
    main()
