# Receitas do catálogo e sua revisão (T-024)

Um agente escreveu estas 95 receitas. Eduardo A. aprovou todas em 2026-12-25. A fonte é `tools/seed/data/diet-recipes.json`; esta folha só facilita a leitura.

- **Lida uma a uma (25 pratos):** a pessoa decidiu sobre aquele prato. No arquivo, `review` é `one-by-one`.
- **Aprovada em conjunto (70 pratos):** entrou pela ordem de publicar tudo e revisar depois. No arquivo, `review` é `bulk`. São as que faltam reler.

## O que olhar na releitura

- **3, 7 e 22** foram recusadas uma a uma e depois incluídas pela ordem de aprovar todos os pratos.
- **28** passou de 200 g para 250 g de tofu a pedido; os números novos ainda não foram confirmados.
- **84** usa salmão, com valores de alimento cru, e o preparo não diz isso. Os pratos 14 e 18 já dizem.
- **60** leva chocolate amargo, que pode ter leite, e está na Vegana. **7** leva pão integral, que pode ter leite ou mel, e está na Vegana.
- **46 e 72** usam pão de farinha refinada na Mediterrânea, e o 46 também na DASH.
- **48** leva chocolate com açúcar na Cetogênica. **67, 70 e 74** são gordos para um pré-treino, e o **76** é quase só fruta batida.
- **Sal e temperos secos** não existem no catálogo de alimentos, então o sódio mostrado não inclui o sal de cozinha.
- **Limites das dietas** (10 g de carboidrato por porção na Cetogênica, 40 g na Low carb, 30 g na Atkins, 600 mg de sódio na DASH) estão em `tools/seed/data/diets.json` e foram propostos por um agente.

## Desjejum

### 1. Omelete de queijo minas e tomate

290 kcal · 20 g de proteína · 4 g de carboidrato · 22 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Ovo de Galinha 110 g, Queijo minas frescal 30 g, Tomate 50 g, Azeite de Oliva 5 g.

1. Bata os ovos e pique o tomate. (3 min)
2. Aqueça o azeite na frigideira e despeje os ovos.
3. Junte o tomate e o queijo, dobre e deixe firmar em fogo baixo. (4 min)

Dietas: Cetogênica, Atkins, Low carb, IIFYM, Jejum. Fase 1 da Atkins.

### 2. Ovos mexidos com espinafre e cogumelos

255 kcal · 18 g de proteína · 5 g de carboidrato · 19 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Ovo de Galinha 110 g, Espinafre 60 g, Cogumelo 60 g, Azeite de Oliva 8 g.

1. Doure os cogumelos fatiados no azeite. (5 min)
2. Junte o espinafre e mexa até murchar. (1 min)
3. Acrescente os ovos batidos e mexa em fogo baixo até firmarem. (2 min)

Dietas: Cetogênica, Atkins, Low carb, Paleo, Mediterrânea. Fase 1 da Atkins.

### 3. Abacate recheado com ovo

240 kcal · 9 g de proteína · 10 g de carboidrato · 21 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Abacate 100 g, Ovo de Galinha 55 g, Cebolinha 5 g.

1. Corte o abacate ao meio, tire o caroço e apoie as metades em uma assadeira.
2. Quebre um ovo em cada cavidade e asse a 200 °C até a clara firmar. (15 min)
3. Finalize com a cebolinha picada.

Dietas: Cetogênica, Atkins, Paleo. Fase 1 da Atkins.

### 4. Tapioca recheada com ovo e mussarela

255 kcal · 13 g de proteína · 31 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Tapioca 80 g, Ovo de Galinha 55 g, Mussarela 20 g.

1. Espalhe a tapioca na frigideira quente até formar um disco. (2 min)
2. Mexa o ovo em outra frigideira até firmar. (2 min)
3. Recheie com o ovo e a mussarela, dobre e aqueça até o queijo derreter. (1 min)

Dietas: IIFYM, Jejum.

### 5. Mingau de aveia com banana

297 kcal · 14 g de proteína · 55 g de carboidrato · 3 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Aveia 40 g, Leite Desnatado 200 g, Banana 80 g.

1. Leve a aveia e o leite ao fogo baixo, mexendo até engrossar. (6 min)
2. Amasse metade da banana e misture ao mingau.
3. Cubra com o resto da banana em rodelas.

Dietas: DASH, IIFYM, Jejum.

### 6. Aveia dormida com morango e chia

312 kcal · 14 g de proteína · 46 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Aveia 40 g, Leite de Soja 150 g, Semente de Chia 10 g, Morango 80 g.

1. Misture a aveia, a chia e o leite de soja em um pote com tampa.
2. Deixe na geladeira de um dia para o outro. (480 min)
3. Cubra com os morangos picados.

Dietas: Vegana, Detox, Jejum.

### 7. Torrada integral com abacate e tomate

228 kcal · 8 g de proteína · 28 g de carboidrato · 11 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Pão Integral 50 g, Abacate 60 g, Tomate 40 g, Limão 5 g.

1. Toste o pão. (3 min)
2. Amasse o abacate com o limão.
3. Espalhe sobre o pão e cubra com o tomate em fatias.

Dietas: Vegana, Mediterrânea, DASH.

### 8. Iogurte com mamão, aveia e castanha-do-pará

259 kcal · 11 g de proteína · 33 g de carboidrato · 10 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Iogurte Natural 170 g, Mamão papaya 100 g, Aveia 20 g, Castanha-do-pará 5 g.

1. Corte o mamão em cubos e pique a castanha.
2. Sirva o iogurte com o mamão, a aveia e a castanha por cima.

Dietas: Mediterrânea, DASH, Detox.

### 9. Cuscuz de milho com ovo e tomate

264 kcal · 10 g de proteína · 33 g de carboidrato · 11 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Cuscuz de milho 120 g, Ovo de Galinha 55 g, Tomate 40 g, Azeite de Oliva 5 g.

1. Cozinhe o cuscuz hidratado no vapor até firmar. Pese depois de pronto. (10 min)
2. Refogue o tomate no azeite e mexa os ovos junto até firmarem. (4 min)
3. Sirva os ovos sobre o cuscuz.

Dietas: DASH, IIFYM, Jejum.

### 10. Tofu mexido com tomate e cebola

190 kcal · 13 g de proteína · 8 g de carboidrato · 13 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Tofu 150 g, Tomate 60 g, Cebola 30 g, Azeite de Oliva 6 g.

1. Refogue a cebola picada no azeite até ficar transparente. (3 min)
2. Esfarele o tofu com um garfo e junte à panela. (4 min)
3. Acrescente o tomate em cubos e aqueça. (2 min)

Dietas: Cetogênica, Atkins, Low carb, Vegana. Fase 1 da Atkins.

### 11. Batata-doce com ovos e couve

321 kcal · 18 g de proteína · 28 g de carboidrato · 16 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Batata Doce 120 g, Ovo de Galinha 110 g, Couve 50 g, Azeite de Oliva 5 g.

1. Cozinhe a batata-doce em cubos até ficar macia. (12 min)
2. Refogue a couve em tiras no azeite. (2 min)
3. Cozinhe os ovos em água fervente e sirva tudo junto. (10 min)

Dietas: Paleo, Detox.

### 12. Panqueca de banana e ovo

272 kcal · 15 g de proteína · 24 g de carboidrato · 14 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Banana 100 g, Ovo de Galinha 110 g, Óleo de Coco 3 g.

1. Amasse a banana e bata com os ovos até a massa ficar lisa.
2. Unte a frigideira com o óleo de coco e despeje pequenas porções.
3. Doure dos dois lados em fogo baixo. (5 min)

Dietas: Paleo, IIFYM.

### 13. Salada de frutas com castanha de caju

Ocasião: Lanche. 229 kcal · 4 g de proteína · 41 g de carboidrato · 7 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Mamão papaya 100 g, Manga 80 g, Banana 60 g, Castanha de Caju 15 g.

1. Corte o mamão, a manga e a banana em cubos.
2. Misture as frutas e cubra com a castanha de caju picada na hora de servir.

Dietas: Paleo, Vegana, Detox.

### 14. Frittata de salmão e aspargos

316 kcal · 25 g de proteína · 3 g de carboidrato · 23 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Ovo de Galinha 110 g, Salmão 50 g, Aspargos 50 g, Azeite de Oliva 5 g.

1. Salteie os aspargos em pedaços no azeite. (4 min)
2. Junte o salmão em cubos e doure. Pese o salmão cru. (3 min)
3. Cubra com os ovos batidos, tampe e deixe firmar em fogo baixo. (8 min)

Dietas: Cetogênica, Atkins, Low carb, Mediterrânea. Fase 1 da Atkins.

### 15. Vitamina de abacate com leite de soja

269 kcal · 9 g de proteína · 21 g de carboidrato · 19 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Abacate 100 g, Leite de Soja 200 g, Limão 5 g.

1. Bata o abacate, o leite de soja e o limão até ficar cremoso.
2. Sirva logo, bem gelada.

Dietas: Low carb, Detox.

### 16. Mingau de quinoa com maçã e nozes

341 kcal · 12 g de proteína · 50 g de carboidrato · 11 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Quinoa 150 g, Leite de Soja 100 g, Maçã 80 g, Nozes 10 g.

1. Aqueça a quinoa já cozida com o leite de soja, mexendo. (5 min)
2. Junte metade da maçã ralada.
3. Cubra com o resto da maçã em cubos e as nozes picadas.

Dietas: Vegana, Mediterrânea, DASH.

## Refeição

### 17. Frango grelhado com brócolis no alho

399 kcal · 50 g de proteína · 9 g de carboidrato · 18 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Peito de Frango 150 g, Brócolis 120 g, Azeite de Oliva 12 g, Alho 3 g.

1. Grelhe o peito de frango até dourar dos dois lados. Pese depois de pronto. (12 min)
2. Cozinhe o brócolis no vapor. (5 min)
3. Doure o alho no azeite, passe o brócolis e sirva com o frango. (2 min)

Dietas: Cetogênica, Atkins, Detox. Fase 1 da Atkins.

### 18. Salmão assado com aspargos e limão

417 kcal · 33 g de proteína · 7 g de carboidrato · 28 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Salmão 150 g, Aspargos 150 g, Azeite de Oliva 8 g, Limão 15 g.

1. Disponha o salmão e os aspargos em uma assadeira e regue com o azeite. Pese o salmão cru.
2. Asse a 200 °C até o peixe lascar. (15 min)
3. Finalize com o limão espremido.

Dietas: Cetogênica, Low carb, Mediterrânea, Detox.

### 19. Peixada de tilápia com tomate e pimentão

330 kcal · 38 g de proteína · 11 g de carboidrato · 16 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Tilápia crua 180 g, Tomate 100 g, Pimentão vermelho 60 g, Cebola 40 g, Azeite de Oliva 12 g, Coentro 5 g.

1. Faça uma cama com a cebola, o tomate e o pimentão em rodelas e regue com o azeite.
2. Coloque a tilápia por cima, tampe e cozinhe em fogo baixo. (20 min)
3. Cubra com o coentro picado.

Dietas: Paleo, DASH, Jejum.

### 20. Bife acebolado com couve refogada

383 kcal · 39 g de proteína · 9 g de carboidrato · 20 g de gordura por porção. Rende 1. Revisão: lida uma a uma.

Uma porção: Coxão Mole 130 g, Couve 100 g, Cebola 40 g, Azeite de Oliva 10 g.

1. Grelhe o bife de coxão mole em frigideira bem quente. Pese depois de pronto. (6 min)
2. Doure a cebola em rodelas com metade do azeite. (5 min)
3. Refogue a couve em tiras no resto do azeite e sirva. (2 min)

Dietas: Cetogênica, Atkins, Paleo, Jejum. Fase 1 da Atkins.

### 21. Arroz, feijão, frango e salada

534 kcal · 47 g de proteína · 62 g de carboidrato · 10 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Arroz Branco 120 g, Feijão Carioca 40 g, Filé de Frango 110 g, Alface 30 g, Tomate 50 g, Azeite de Oliva 5 g.

1. Deixe o feijão de molho e cozinhe na pressão. O peso é do grão cru. (30 min)
2. Grelhe o frango. Pese depois de pronto. (12 min)
3. Sirva com o arroz cozido e a salada de alface e tomate, regada com o azeite.

Dietas: DASH, IIFYM, Jejum.

### 22. Feijão-preto com arroz, couve e laranja

478 kcal · 17 g de proteína · 82 g de carboidrato · 10 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Feijão Preto 50 g, Arroz Branco 130 g, Couve 80 g, Laranja 80 g, Alho 3 g, Azeite de Oliva 8 g.

1. Deixe o feijão de molho e cozinhe na pressão. O peso é do grão cru. (35 min)
2. Doure metade do alho no azeite e junte ao feijão. (2 min)
3. Refogue a couve com o resto do alho e sirva com o arroz cozido e a laranja em gomos. (3 min)

Dietas: Vegana, Jejum.

### 23. Grão-de-bico com espinafre e tomate

441 kcal · 21 g de proteína · 60 g de carboidrato · 15 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Grão-de-bico 180 g, Espinafre 100 g, Tomate 100 g, Cebola 30 g, Azeite de Oliva 10 g, Alho 3 g.

1. Refogue a cebola e o alho no azeite. (4 min)
2. Junte o tomate picado e o grão-de-bico já cozido e deixe apurar. (12 min)
3. Acrescente o espinafre e mexa até murchar. (2 min)

Dietas: Vegana, Mediterrânea, Detox.

### 24. Macarrão com sardinha e tomate

476 kcal · 28 g de proteína · 50 g de carboidrato · 18 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Macarrão Cozido 180 g, Sardinha 70 g, Tomate 100 g, Alho 3 g, Salsa 3 g, Azeite de Oliva 8 g.

1. Cozinhe o macarrão até ficar al dente. Pese depois de cozido. (9 min)
2. Doure o alho no azeite, junte o tomate e deixe apurar. (8 min)
3. Escorra a sardinha em conserva e pese sem o óleo. Misture com o macarrão e cubra com a salsa. (2 min)

Dietas: Mediterrânea, IIFYM, Jejum.

### 25. Berinjela recheada com carne moída

332 kcal · 35 g de proteína · 18 g de carboidrato · 15 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Berinjela 200 g, Carne Moída Bovina 10% Gordura 120 g, Tomate 80 g, Cebola 30 g, Azeite de Oliva 5 g.

1. Corte a berinjela ao meio, retire parte da polpa e asse as metades a 200 °C. (15 min)
2. Refogue a cebola no azeite e junte a carne, a polpa e o tomate. O peso é da carne pronta. (10 min)
3. Recheie as metades e volte ao forno. (10 min)

Dietas: Atkins, Low carb, Paleo. Fase 2 da Atkins.

### 26. Escondidinho de batata-doce com frango

444 kcal · 41 g de proteína · 45 g de carboidrato · 11 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Batata Doce 200 g, Peito de Frango 120 g, Cebola 30 g, Tomate 50 g, Azeite de Oliva 6 g.

1. Cozinhe a batata-doce e amasse até virar purê. (15 min)
2. Refogue a cebola e o tomate no azeite e junte o frango cozido e desfiado. O peso é do frango pronto. (6 min)
3. Cubra o frango com o purê e doure no forno a 200 °C. (15 min)

Dietas: Paleo, DASH, IIFYM.

### 27. Lentilha com quinoa, cenoura e abobrinha

416 kcal · 19 g de proteína · 58 g de carboidrato · 13 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Lentilha 150 g, Quinoa 100 g, Cenoura 50 g, Abobrinha 80 g, Azeite de Oliva 10 g.

1. Salteie a cenoura em cubos no azeite. (5 min)
2. Junte a abobrinha e mexa até ficar macia. (4 min)
3. Misture a lentilha e a quinoa já cozidas e aqueça. (3 min)

Dietas: Vegana, DASH, Detox.

### 28. Tofu com pak choi e shiitake

317 kcal · 24 g de proteína · 16 g de carboidrato · 21 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Tofu 250 g, Pak choi 100 g, Shiitake 80 g, Cenoura 40 g, Óleo de gergelim 8 g.

1. Doure o tofu em cubos em metade do óleo de gergelim. (8 min)
2. Salteie o shiitake e a cenoura em tiras no resto do óleo. (4 min)
3. Junte o pak choi, volte o tofu à panela e sirva. (2 min)

Dietas: Low carb, Vegana, Detox.

### 29. Lombo suíno com repolho refogado

357 kcal · 37 g de proteína · 9 g de carboidrato · 17 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Lombo Suíno 130 g, Repolho 140 g, Azeite de Oliva 8 g, Alho 3 g.

1. Asse o lombo em fatias a 200 °C, até não haver parte crua no centro. Pese depois de pronto. (25 min)
2. Doure o alho no azeite. (1 min)
3. Junte o repolho fatiado, refogue até ficar macio e sirva com o lombo. (7 min)

Dietas: Cetogênica, Atkins, Low carb. Fase 1 da Atkins.

### 30. Frango com quiabo

366 kcal · 34 g de proteína · 9 g de carboidrato · 21 g de gordura por porção. Rende 2. Revisão: lida uma a uma.

Uma porção: Sobrecoxa de Frango 140 g, Quiabo 90 g, Cebola 30 g, Azeite de Oliva 5 g.

1. Doure a sobrecoxa no azeite. (8 min)
2. Junte a cebola picada e um pouco de água, tampe e cozinhe. Pese o frango depois de pronto. (20 min)
3. Acrescente o quiabo em rodelas e cozinhe destampado. (8 min)

Dietas: Atkins, Paleo, IIFYM. Fase 1 da Atkins.

### 31. Bacalhau ao forno com batata e azeitona

428 kcal · 34 g de proteína · 37 g de carboidrato · 16 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Bacalhau 130 g, Batata Inglesa 180 g, Azeitona preta 20 g, Pimentão verde 40 g, Cebola 40 g, Azeite de Oliva 12 g.

1. Cozinhe a batata em rodelas até ficar quase macia. (10 min)
2. Monte camadas de batata, bacalhau fresco, pimentão e cebola e regue com o azeite.
3. Junte a azeitona e asse a 200 °C. (25 min)

Dietas: Mediterrânea, IIFYM.

### 32. Espaguete de abobrinha com camarão

311 kcal · 39 g de proteína · 9 g de carboidrato · 14 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Abobrinha 200 g, Camarão 150 g, Tomate 40 g, Alho 4 g, Azeite de Oliva 13 g.

1. Corte a abobrinha em fios finos.
2. Doure o alho no azeite e salteie o camarão até ficar rosado. Pese depois de pronto. (4 min)
3. Junte a abobrinha e o tomate em cubos e mexa só até aquecer. (2 min)

Dietas: Cetogênica, Low carb, Mediterrânea.

### 33. Ensopado de feijão-branco com legumes

339 kcal · 16 g de proteína · 49 g de carboidrato · 10 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Feijão Branco 60 g, Cenoura 60 g, Tomate 80 g, Couve 50 g, Alho 3 g, Azeite de Oliva 9 g.

1. Deixe o feijão de molho e cozinhe na pressão. O peso é do grão cru. (25 min)
2. Refogue o alho, a cenoura e o tomate no azeite. (6 min)
3. Junte o feijão com o caldo e a couve em tiras e deixe engrossar. (10 min)

Dietas: Vegana, DASH.

## Lanche

### 34. Homus com palitos de cenoura e pepino

180 kcal · 6 g de proteína · 25 g de carboidrato · 7 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Grão-de-bico 60 g, Cenoura 60 g, Pepino 60 g, Limão 5 g, Alho 1 g, Azeite de Oliva 5 g.

1. Bata o grão-de-bico cozido com o limão, o alho e o azeite até virar uma pasta.
2. Corte a cenoura e o pepino em palitos e sirva com a pasta.

Dietas: Vegana, Mediterrânea, DASH, Detox.

### 35. Espetinho de queijo minas, tomate e manjericão

147 kcal · 8 g de proteína · 4 g de carboidrato · 11 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Queijo minas frescal 40 g, Tomate 80 g, Manjericão 3 g, Azeite de Oliva 3 g.

1. Corte o queijo em cubos e o tomate em gomos.
2. Monte os espetinhos, alternando com folhas de manjericão, e regue com o azeite.

Dietas: Cetogênica, Atkins, Low carb, IIFYM. Fase 1 da Atkins.

### 36. Maçã com pasta de amêndoa

160 kcal · 4 g de proteína · 21 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Maçã 130 g, Pasta de amêndoa 15 g.

1. Corte a maçã em gomos.
2. Sirva com a pasta de amêndoa para mergulhar.

Dietas: Paleo, Vegana, DASH, Detox.

### 37. Ovos de codorna com azeitona e tomate

124 kcal · 8 g de proteína · 2 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Ovo de codorna 60 g, Azeitona verde 15 g, Tomate 40 g.

1. Cozinhe os ovos de codorna em água fervente e descasque. (5 min)
2. Misture com a azeitona e o tomate em cubos.

Dietas: Cetogênica, Atkins, Mediterrânea. Fase 1 da Atkins.

### 38. Guacamole com talos de aipo

115 kcal · 2 g de proteína · 10 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Abacate 60 g, Tomate 30 g, Cebola 10 g, Coentro 3 g, Limão 8 g, Aipo 50 g.

1. Amasse o abacate com o limão.
2. Misture o tomate, a cebola e o coentro bem picados.
3. Sirva com o aipo em palitos.

Dietas: Cetogênica, Low carb, Paleo, Vegana, Detox.

### 39. Iogurte com morango e linhaça

179 kcal · 8 g de proteína · 18 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Iogurte Natural 170 g, Morango 100 g, Semente de Linhaça 8 g.

1. Pique os morangos.
2. Sirva o iogurte com os morangos e a linhaça por cima.

Dietas: Low carb, Mediterrânea, DASH, Detox, Jejum.

### 40. Mix de castanha-do-pará, nozes e amêndoas

201 kcal · 5 g de proteína · 5 g de carboidrato · 19 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Castanha-do-pará 8 g, Nozes 12 g, Amêndoas 12 g.

1. Toste as nozes e as amêndoas em frigideira seca, mexendo sempre. (4 min)
2. Junte a castanha-do-pará picada e espere esfriar.

Dietas: Atkins, Low carb, Paleo, Mediterrânea, Jejum. Fase 1 da Atkins.

### 41. Pipoca de panela

127 kcal · 2 g de proteína · 18 g de carboidrato · 5 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Milho 25 g, Óleo de Girassol 4 g.

1. Aqueça o óleo com o milho em panela tampada, em fogo médio.
2. Balance a panela até os estouros ficarem espaçados. (5 min)

Dietas: Vegana, DASH, IIFYM, Jejum.

### 42. Sanduíche integral de atum

196 kcal · 21 g de proteína · 22 g de carboidrato · 3 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Pão Integral 50 g, Atum 50 g, Tomate 30 g, Alface 10 g.

1. Grelhe o atum, espere esfriar e desfie. Pese depois de pronto. (6 min)
2. Monte o pão com o atum, o tomate em rodelas e a alface.

Dietas: IIFYM, Jejum.

### 43. Chips de couve no forno

103 kcal · 3 g de proteína · 5 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Couve 100 g, Azeite de Oliva 8 g.

1. Seque bem a couve, rasgue em pedaços e envolva no azeite.
2. Asse a 150 °C em uma só camada até ficar crocante. (15 min)

Dietas: Cetogênica, Atkins, Detox. Fase 1 da Atkins.

### 44. Rolinhos de peru com abacate

147 kcal · 18 g de proteína · 4 g de carboidrato · 7 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Peito de Peru 60 g, Abacate 40 g, Alface 15 g.

1. Fatie bem fino o peito de peru assado, sem embutido. Pese depois de assado.
2. Amasse o abacate e espalhe sobre as fatias.
3. Cubra com a alface e enrole.

Dietas: Cetogênica, Atkins, Low carb, Paleo. Fase 1 da Atkins.

### 45. Milho cozido com manteiga

139 kcal · 4 g de proteína · 23 g de carboidrato · 5 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Milho Verde 120 g, Manteiga 5 g.

1. Cozinhe a espiga de milho em água fervente. O peso é só dos grãos. (20 min)
2. Passe a manteiga com o milho ainda quente.

Dietas: IIFYM, Jejum.

### 46. Pão sírio com ricota, pepino e hortelã

187 kcal · 8 g de proteína · 25 g de carboidrato · 6 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Pão sírio / pita 40 g, Ricota 40 g, Pepino 40 g, Hortelã 2 g.

1. Amasse a ricota com a hortelã picada.
2. Aqueça o pão sírio. (1 min)
3. Recheie com a ricota e o pepino em fatias finas.

Dietas: Mediterrânea, DASH, IIFYM.

### 47. Palitos de batata-doce assados

173 kcal · 2 g de proteína · 30 g de carboidrato · 5 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Batata Doce 150 g, Azeite de Oliva 5 g.

1. Corte a batata-doce em palitos e envolva no azeite.
2. Asse a 200 °C, virando na metade do tempo. (30 min)

Dietas: Paleo, Vegana.

## Sobremesa

### 48. Mousse de abacate com chocolate amargo

144 kcal · 2 g de proteína · 9 g de carboidrato · 12 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Abacate 60 g, Chocolate Amargo 70% 8 g.

1. Derreta o chocolate em banho-maria. (3 min)
2. Bata o abacate até ficar liso e misture o chocolate.
3. Leve à geladeira. (60 min)

Dietas: Cetogênica, Atkins, Low carb, IIFYM. Fase 1 da Atkins.

### 49. Morangos com creme de leite

128 kcal · 1 g de proteína · 7 g de carboidrato · 11 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Morango 80 g, Creme de Leite 30 g.

1. Corte os morangos ao meio.
2. Bata o creme de leite bem gelado até encorpar e sirva sobre os morangos. (3 min)

Dietas: Cetogênica, Atkins, IIFYM. Fase 1 da Atkins.

### 50. Maçã assada com nozes

143 kcal · 2 g de proteína · 22 g de carboidrato · 7 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Maçã 150 g, Nozes 10 g.

1. Retire o miolo da maçã sem furar o fundo.
2. Recheie com as nozes picadas e asse a 180 °C. (30 min)

Dietas: Low carb, Paleo, Mediterrânea, DASH, Detox.

### 51. Banana assada com amendoim

157 kcal · 4 g de proteína · 25 g de carboidrato · 6 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Banana 100 g, Amendoim 12 g.

1. Asse a banana com a casca a 200 °C até escurecer. (15 min)
2. Abra a casca e cubra com o amendoim torrado e picado.

Dietas: Vegana, DASH, IIFYM, Jejum.

### 52. Creme gelado de iogurte grego com morango

101 kcal · 15 g de proteína · 9 g de carboidrato · 1 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Iogurte Grego 120 g, Morango 60 g, Gelatina sem sabor 3 g.

1. Hidrate a gelatina em um pouco de água e aqueça até dissolver. (2 min)
2. Misture ao iogurte e divida em taças.
3. Leve à geladeira até firmar e cubra com os morangos picados. (120 min)

Dietas: Cetogênica, Atkins, Low carb, DASH. Fase 1 da Atkins.

### 53. Pera cozida no suco de uva

134 kcal · 1 g de proteína · 34 g de carboidrato · 0 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Pera 150 g, Suco de Uva 80 g.

1. Descasque a pera e coloque em uma panela pequena com o suco de uva.
2. Cozinhe em fogo baixo, virando de vez em quando, até ficar macia. (25 min)
3. Sirva com o caldo reduzido.

Dietas: Vegana, Mediterrânea, DASH, Detox.

### 54. Arroz-doce com mel

208 kcal · 6 g de proteína · 37 g de carboidrato · 4 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Arroz Branco 80 g, Leite Integral 120 g, Mel 10 g.

1. Leve o arroz já cozido ao fogo baixo com o leite, mexendo até ficar cremoso. (15 min)
2. Desligue o fogo e misture o mel.

Dietas: IIFYM, Jejum.

### 55. Figo com ricota e mel

161 kcal · 6 g de proteína · 21 g de carboidrato · 7 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Figo 80 g, Ricota 50 g, Mel 5 g.

1. Corte os figos em quatro, sem separar a base.
2. Recheie com a ricota amassada e regue com o mel.

Dietas: Mediterrânea, IIFYM, Jejum.

### 56. Sorvete de banana e manga

119 kcal · 2 g de proteína · 30 g de carboidrato · 1 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Banana 80 g, Manga 80 g.

1. Congele a banana e a manga em cubos. (240 min)
2. Bata as frutas congeladas até virarem creme e sirva na hora.

Dietas: Paleo, Vegana, Detox, Jejum.

### 57. Creme de ricota com morango e amêndoas

164 kcal · 9 g de proteína · 7 g de carboidrato · 12 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Ricota 60 g, Morango 40 g, Amêndoas 8 g.

1. Bata a ricota com metade dos morangos até ficar lisa.
2. Cubra com o resto dos morangos e as amêndoas picadas.

Dietas: Cetogênica, Atkins, Low carb, Mediterrânea. Fase 1 da Atkins.

### 58. Pudim de chia com manga

214 kcal · 9 g de proteína · 26 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Semente de Chia 20 g, Leite de Soja 150 g, Manga 60 g.

1. Misture a chia ao leite de soja e mexa de novo depois de alguns minutos. (10 min)
2. Leve à geladeira até engrossar. (180 min)
3. Cubra com a manga em cubos.

Dietas: Low carb, Vegana, DASH.

### 59. Abacaxi grelhado com castanha de caju

141 kcal · 3 g de proteína · 23 g de carboidrato · 5 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Abacaxi 150 g, Castanha de Caju 12 g.

1. Grelhe o abacaxi em rodelas até marcar dos dois lados. (6 min)
2. Cubra com a castanha de caju picada.

Dietas: Paleo, Detox.

### 60. Amêndoas cobertas com chocolate amargo

141 kcal · 3 g de proteína · 8 g de carboidrato · 11 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Chocolate Amargo 70% 12 g, Amêndoas 12 g.

1. Derreta o chocolate em banho-maria. (3 min)
2. Misture as amêndoas e separe em montinhos sobre papel-manteiga.
3. Leve à geladeira até endurecer. (30 min)

Dietas: Cetogênica, Atkins, Vegana, Jejum. Fase 1 da Atkins.

### 61. Figo assado com amêndoas

132 kcal · 3 g de proteína · 21 g de carboidrato · 5 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Figo 100 g, Amêndoas 10 g.

1. Abra os figos em cruz e disponha em uma assadeira.
2. Recheie com as amêndoas picadas e asse a 180 °C. (12 min)

Dietas: Paleo, Mediterrânea.

### 62. Creme de abacate, banana e limão

182 kcal · 2 g de proteína · 18 g de carboidrato · 14 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Abacate 90 g, Banana 40 g, Limão 10 g.

1. Bata o abacate, a banana e o limão até ficar liso.
2. Leve à geladeira antes de servir. (30 min)

Dietas: Paleo, Detox.

## Pré-treino

### 63. Banana com aveia e mel

191 kcal · 5 g de proteína · 43 g de carboidrato · 2 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Banana 100 g, Aveia 20 g, Mel 8 g.

1. Corte a banana em rodelas.
2. Cubra com a aveia e regue com o mel.

Dietas: DASH, IIFYM, Jejum.

### 64. Tapioca com banana

203 kcal · 1 g de proteína · 51 g de carboidrato · 0 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Tapioca 100 g, Banana 60 g.

1. Espalhe a tapioca na frigideira quente até formar um disco. (2 min)
2. Recheie com a banana em rodelas, dobre e aqueça. (1 min)

Dietas: Vegana, IIFYM, Jejum.

### 65. Batata-doce com ovo cozido

208 kcal · 10 g de proteína · 31 g de carboidrato · 6 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Batata Doce 150 g, Ovo de Galinha 55 g.

1. Cozinhe a batata-doce em rodelas até ficar macia. (12 min)
2. Cozinhe o ovo em água fervente e sirva junto. (9 min)

Dietas: Paleo, DASH, IIFYM, Jejum.

### 66. Pão integral com pasta de amêndoa e banana

217 kcal · 8 g de proteína · 30 g de carboidrato · 8 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Pão Integral 40 g, Pasta de amêndoa 12 g, Banana 50 g.

1. Toste o pão. (3 min)
2. Espalhe a pasta de amêndoa e cubra com a banana em rodelas.

Dietas: Vegana, Mediterrânea, DASH.

### 67. Café com creme de leite

86 kcal · 1 g de proteína · 1 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Café Preto 150 g, Creme de Leite 25 g.

1. Passe o café. (4 min)
2. Bata o creme de leite com o café quente até formar espuma. (1 min)

Dietas: Cetogênica, Atkins. Fase 1 da Atkins.

### 68. Vitamina de banana, soja e aveia

238 kcal · 10 g de proteína · 40 g de carboidrato · 5 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Banana 80 g, Leite de Soja 200 g, Aveia 15 g.

1. Bata a banana, o leite de soja e a aveia até ficar liso.
2. Sirva logo, antes que a aveia engrosse.

Dietas: Vegana, DASH, Detox, Jejum.

### 69. Vitamina de manga, laranja e cenoura

147 kcal · 3 g de proteína · 37 g de carboidrato · 1 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Manga 100 g, Laranja 150 g, Cenoura 40 g.

1. Descasque a laranja e retire as sementes.
2. Bata com a manga e a cenoura ralada até ficar liso.

Dietas: Paleo, Vegana, Detox.

### 70. Mussarela com abacate e tomate

180 kcal · 12 g de proteína · 6 g de carboidrato · 13 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Mussarela 40 g, Abacate 40 g, Tomate 20 g.

1. Corte a mussarela em fatias e o abacate em lâminas.
2. Enrole o abacate e o tomate nas fatias de mussarela.

Dietas: Cetogênica, Atkins, Low carb, IIFYM. Fase 1 da Atkins.

### 71. Morangos com macadâmia

134 kcal · 2 g de proteína · 8 g de carboidrato · 12 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Morango 80 g, Macadâmia 15 g.

1. Corte os morangos ao meio.
2. Misture com a macadâmia picada.

Dietas: Cetogênica, Atkins, Low carb, Paleo. Fase 1 da Atkins.

### 72. Pão francês com ricota e mel

197 kcal · 7 g de proteína · 30 g de carboidrato · 5 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Pão francês 40 g, Ricota 30 g, Mel 8 g.

1. Aqueça o pão. (3 min)
2. Espalhe a ricota e regue com o mel.

Dietas: Mediterrânea, IIFYM, Jejum.

### 73. Iogurte com uva e aveia

195 kcal · 8 g de proteína · 30 g de carboidrato · 6 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Iogurte Natural 150 g, Uva rubi 80 g, Aveia 15 g.

1. Corte as uvas ao meio e retire as sementes.
2. Sirva o iogurte com as uvas e a aveia.

Dietas: Low carb, Mediterrânea, DASH, Detox.

### 74. Queijo coalho grelhado com abobrinha

139 kcal · 9 g de proteína · 3 g de carboidrato · 10 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Queijo coalho 40 g, Abobrinha 60 g.

1. Corte o queijo coalho e a abobrinha em fatias.
2. Grelhe em frigideira antiaderente até dourar dos dois lados. (6 min)

Dietas: Cetogênica, Atkins. Fase 1 da Atkins.

### 75. Maçã com castanha-do-pará

120 kcal · 2 g de proteína · 19 g de carboidrato · 6 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Maçã 130 g, Castanha-do-pará 8 g.

1. Corte a maçã em gomos.
2. Sirva com a castanha-do-pará.

Dietas: Low carb, Paleo, Vegana, Mediterrânea, Detox.

### 76. Suco verde de couve, laranja e maçã

145 kcal · 3 g de proteína · 37 g de carboidrato · 1 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Couve 30 g, Laranja 200 g, Maçã 80 g.

1. Descasque a laranja e retire as sementes.
2. Bata com a couve e a maçã em cubos e beba sem coar.

Dietas: Paleo, Detox.

### 77. Barquinhas de pepino com atum

126 kcal · 15 g de proteína · 4 g de carboidrato · 6 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Pepino 100 g, Atum 50 g, Azeite de Oliva 5 g.

1. Grelhe o atum, espere esfriar e desfie. Pese depois de pronto. (6 min)
2. Corte o pepino ao meio no comprimento e retire as sementes.
3. Misture o atum com o azeite e recheie o pepino.

Dietas: Cetogênica, Atkins, Low carb, Mediterrânea. Fase 1 da Atkins.

## Pós-treino

### 78. Shake de whey com banana e leite

296 kcal · 34 g de proteína · 38 g de carboidrato · 2 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Whey Protein Concentrado 30 g, Banana 100 g, Leite Desnatado 250 g.

1. Bata o leite com a banana até ficar liso.
2. Junte o whey e bata só até misturar.

Dietas: IIFYM, Jejum.

### 79. Frango com batata-doce e brócolis

424 kcal · 42 g de proteína · 42 g de carboidrato · 10 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Filé de Frango 120 g, Batata Doce 180 g, Brócolis 80 g, Azeite de Oliva 5 g.

1. Asse a batata-doce em cubos com o azeite a 200 °C. (25 min)
2. Grelhe o frango. Pese depois de pronto. (12 min)
3. Cozinhe o brócolis no vapor e sirva tudo junto. (5 min)

Dietas: Paleo, DASH, Detox, IIFYM.

### 80. Omelete de claras com cottage e espinafre

259 kcal · 30 g de proteína · 5 g de carboidrato · 13 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Clara de ovo 150 g, Ovo de Galinha 55 g, Queijo cottage 50 g, Espinafre 40 g, Azeite de Oliva 5 g.

1. Bata as claras com o ovo inteiro.
2. Murche o espinafre no azeite e despeje a mistura por cima. (4 min)
3. Recheie com o cottage, dobre e sirva. (1 min)

Dietas: Cetogênica, Atkins, Low carb. Fase 1 da Atkins.

### 81. Atum com arroz e ervilha

420 kcal · 35 g de proteína · 50 g de carboidrato · 7 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Atum 100 g, Arroz Branco 150 g, Ervilha 60 g, Azeite de Oliva 5 g.

1. Sele o atum em frigideira quente. Pese depois de pronto. (5 min)
2. Aqueça o arroz cozido com a ervilha e o azeite. (4 min)
3. Sirva o atum fatiado sobre o arroz.

Dietas: Mediterrânea, IIFYM, Jejum.

### 82. Tofu com arroz, cenoura e ervilha-torta

418 kcal · 20 g de proteína · 54 g de carboidrato · 14 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Tofu 180 g, Arroz Branco 150 g, Cenoura 40 g, Ervilha Torta 60 g, Óleo de gergelim 5 g.

1. Doure o tofu em cubos no óleo de gergelim. (8 min)
2. Junte a cenoura em tiras e a ervilha-torta e salteie. (4 min)
3. Sirva sobre o arroz cozido.

Dietas: Vegana, DASH.

### 83. Iogurte grego batido com whey e morango

218 kcal · 39 g de proteína · 14 g de carboidrato · 1 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Iogurte Grego 200 g, Whey Protein Isolado 20 g, Morango 80 g.

1. Misture o whey ao iogurte até não restarem grumos.
2. Cubra com os morangos picados.

Dietas: Low carb, IIFYM.

### 84. Salmão com quinoa e espinafre

479 kcal · 32 g de proteína · 34 g de carboidrato · 23 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Salmão 120 g, Quinoa 150 g, Espinafre 60 g, Azeite de Oliva 4 g.

1. Grelhe o salmão com a pele para baixo e vire no final. (8 min)
2. Murche o espinafre no azeite. (2 min)
3. Misture a quinoa cozida ao espinafre e sirva com o salmão.

Dietas: Mediterrânea, DASH, Detox, Jejum.

### 85. Salada morna de lentilha com ovo

403 kcal · 29 g de proteína · 35 g de carboidrato · 18 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Lentilha 150 g, Ovo de Galinha 110 g, Tomate 60 g, Cebola 20 g, Azeite de Oliva 6 g.

1. Cozinhe os ovos em água fervente e corte em quatro. (9 min)
2. Refogue a cebola no azeite e aqueça a lentilha já cozida. (4 min)
3. Misture o tomate em cubos e cubra com os ovos.

Dietas: Mediterrânea, DASH.

### 86. Carne moída com abobrinha e tomate

309 kcal · 37 g de proteína · 7 g de carboidrato · 16 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Carne Moída Bovina 10% Gordura 130 g, Abobrinha 150 g, Tomate 60 g, Azeite de Oliva 5 g.

1. Doure a carne no azeite, soltando com a colher. Pese depois de pronta. (8 min)
2. Junte o tomate picado e deixe apurar. (4 min)
3. Acrescente a abobrinha em cubos e cozinhe até ficar macia. (5 min)

Dietas: Cetogênica, Atkins, Paleo. Fase 1 da Atkins.

### 87. Shake de tofu, banana e amendoim

342 kcal · 18 g de proteína · 41 g de carboidrato · 14 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Tofu 80 g, Leite de Soja 250 g, Banana 100 g, Amendoim 10 g.

1. Bata o tofu com o leite de soja até ficar liso.
2. Junte a banana e o amendoim torrado e bata de novo.

Dietas: Vegana.

### 88. Salada de quinoa com grão-de-bico e pepino

419 kcal · 17 g de proteína · 64 g de carboidrato · 12 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Quinoa 120 g, Grão-de-bico 120 g, Pimentão vermelho 50 g, Pepino 60 g, Limão 10 g, Azeite de Oliva 6 g.

1. Corte o pimentão e o pepino em cubos pequenos.
2. Misture com a quinoa e o grão-de-bico já cozidos e frios.
3. Tempere com o limão e o azeite.

Dietas: Vegana, Mediterrânea, Detox.

### 89. Baião de feijão-fradinho com coentro

361 kcal · 15 g de proteína · 61 g de carboidrato · 7 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Feijão Fradinho 50 g, Arroz Branco 100 g, Tomate 50 g, Coentro 3 g, Azeite de Oliva 6 g.

1. Cozinhe o feijão até ficar macio, sem desmanchar. O peso é do grão cru. (35 min)
2. Refogue o tomate no azeite. (4 min)
3. Misture o feijão e o arroz cozido e cubra com o coentro. (3 min)

Dietas: Vegana, DASH, Jejum.

### 90. Peru com purê de couve-flor

305 kcal · 47 g de proteína · 9 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Peito de Peru 150 g, Couve-flor 180 g, Manteiga 8 g.

1. Cozinhe a couve-flor até ficar bem macia e escorra. (12 min)
2. Bata a couve-flor com a manteiga até virar purê.
3. Grelhe o peito de peru em fatias e sirva sobre o purê. Pese depois de pronto. (10 min)

Dietas: Cetogênica, Atkins, Low carb. Fase 1 da Atkins.

### 91. Tilápia com mandioca e vinagrete

412 kcal · 34 g de proteína · 49 g de carboidrato · 9 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Tilápia crua 160 g, Mandioca cozida 150 g, Tomate 50 g, Cebola 20 g, Vinagre 5 g, Azeite de Oliva 6 g.

1. Misture o tomate e a cebola picados com o vinagre e metade do azeite.
2. Grelhe a tilápia no resto do azeite. (8 min)
3. Sirva com a mandioca cozida e o vinagrete.

Dietas: Paleo, Detox, Jejum.

### 92. Salada de camarão com abacate

263 kcal · 36 g de proteína · 10 g de carboidrato · 11 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Camarão 140 g, Abacate 70 g, Pepino 60 g, Limão 10 g.

1. Cozinhe o camarão em água fervente e espere esfriar. Pese depois de pronto. (3 min)
2. Corte o abacate e o pepino em cubos.
3. Misture tudo e tempere com o limão.

Dietas: Cetogênica, Atkins, Low carb, Paleo, Detox. Fase 1 da Atkins.

### 93. Macarrão com ragu de lentilha

447 kcal · 21 g de proteína · 73 g de carboidrato · 9 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Macarrão Cozido 160 g, Lentilha 130 g, Tomate 120 g, Cebola 30 g, Azeite de Oliva 6 g.

1. Refogue a cebola no azeite e junte o tomate picado. (8 min)
2. Acrescente a lentilha já cozida e deixe engrossar. (10 min)
3. Cozinhe o macarrão e sirva com o ragu. Pese depois de cozido. (9 min)

Dietas: Vegana.

### 94. Músculo cozido com cenoura e batata-doce

391 kcal · 38 g de proteína · 35 g de carboidrato · 10 g de gordura por porção. Rende 2. Revisão: aprovada em conjunto, falta reler.

Uma porção: Músculo 130 g, Batata Doce 120 g, Cenoura 80 g, Cebola 30 g, Azeite de Oliva 4 g.

1. Doure o músculo em cubos no azeite com a cebola. (8 min)
2. Cubra com água e cozinhe na pressão. Pese a carne depois de pronta. (35 min)
3. Junte a cenoura e a batata-doce em pedaços e cozinhe até ficarem macias. (15 min)

Dietas: Paleo, IIFYM.

### 95. Salada de sardinha com ovo

324 kcal · 31 g de proteína · 4 g de carboidrato · 21 g de gordura por porção. Rende 1. Revisão: aprovada em conjunto, falta reler.

Uma porção: Sardinha 90 g, Ovo de Galinha 55 g, Alface 40 g, Pepino 50 g, Azeite de Oliva 5 g.

1. Cozinhe o ovo em água fervente e corte em quatro. (9 min)
2. Monte a alface e o pepino em rodelas no prato.
3. Cubra com a sardinha e o ovo e regue com o azeite.

Dietas: Cetogênica, Atkins, Low carb, Mediterrânea. Fase 1 da Atkins.
