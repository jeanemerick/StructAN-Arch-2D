# StructAN-Arch-2D — análise estrutural 2D de pórticos e arcos

Aplicação para análise linear elástica de estruturas reticuladas planas (vigas, pórticos, treliças e **arcos definidos por uma equação y = f(x)**, por uma tabela de coordenadas ou pela **linha de pressões** do carregamento). Calcula reações de apoio, esforço normal (N), esforço cortante (Q), momento fletor (M), a configuração deformada, **linhas de influência** e a envoltória de um **trem-tipo**.

A ideia é a de uma ferramenta no espírito do Ftool, com interface mais enxuta e com o recurso que ele não tem: modelar arcos a partir da relação entre x e y, ou entre dois nós a partir da altura do arco.

O manual completo está dentro do programa, no botão **Ajuda** (ou tecla F1), com índice, busca e figuras.

## Como abrir

O programa inteiro está num único arquivo: **`docs/index.html`**. Basta abri-lo no navegador (Chrome, Edge ou Firefox) com dois cliques — não precisa de instalação nem de internet.

Endereço público: **https://jeanemerick.github.io/StructAN-Arch-2D/**

### Publicar no GitHub Pages

1. No GitHub, abra o repositório e entre em **Settings → Pages**.
2. Em **Source**, escolha **Deploy from a branch**.
3. Em **Branch**, escolha `main` e, ao lado, a pasta **/docs** (a pasta **/ (root)** também funciona: o `index.html` da raiz leva ao programa). Clique em **Save**.
4. Depois de um ou dois minutos, a aplicação fica em `https://<conta>.github.io/<repositório>/`.

A cada envio de código para esse ramo, o endereço é atualizado sozinho.

### Página hospedada no Claude

`npm run build:artifact` gera `dist/structan-arch-2d.html`, a versão preparada para publicar como página (Artifact) no claude.ai. Nela, Salvar e Exportar passam pela confirmação da plataforma, e o tema claro ou escuro acompanha o de quem abre.

## A tela

- **Coluna esquerda**: a **árvore do modelo**, como nos programas de elementos finitos (nós, barras, arcos, seções, apoios, rótulas, ações, resultados e análises); um clique seleciona o item e abre o editor logo a seguir.
- **Faixa de ferramentas** sobre o desenho (no celular, só os ícones).
- **Explicações em janela suspensa**: passe o mouse sobre o ⓘ ao lado de um campo (ou toque nele) para ver o que ele significa.
- Termos técnicos: as forças e momentos aplicados nos nós formam o grupo **Ações** (um momento é uma ação, e não uma carga).

## Montando um modelo

| Ferramenta | Atalho | O que faz |
|---|---|---|
| Selecionar | V | Clique num nó ou barra (no desenho ou na árvore à esquerda) para editar; Shift+clique soma ou retira itens. Arrastar no fundo faz a janela de seleção (da esquerda para a direita: só o que estiver inteiro dentro; da direita para a esquerda: o que ela tocar). |
| Nó | N | Lista com **Clicar no desenho** e **Informar coordenadas** (X e Y digitados, Enter cria e o cursor volta ao X). |
| Barra | B | Clique no ponto inicial e no final; a barra seguinte começa no último nó. Esc ou botão direito encerra. |
| Arco | A | Formulário do arco, com quatro modos: entre dois nós (altura e forma), tabela de coordenadas, equação y = f(x) (natureza escolhida) e linha de pressões. |
| Duplicar | Ctrl+D | Copia a seleção com apoios, cargas, rótulas, tipos, seções e temperatura, deslocada para o lado com folga para os diagramas. |

Outros atalhos: **F** enquadra o modelo, **Del** exclui a seleção, **Ctrl+A** seleciona tudo, **Ctrl+Z / Ctrl+Y** desfazem e refazem, **Enter** confirma os formulários e **Esc** volta um passo (barra em construção, formulário, vista de resultado, seleção).

- Mover a vista: botão do meio, botão direito ou Espaço + arrastar; no celular, arrastar com o dedo. Roda do mouse: zoom.
- **Grade**: passo livre (0,01; 0,1; 2,5…). Com o snap desligado, o clique é arredondado ao milímetro; coordenadas digitadas ficam como foram digitadas.
- **Ligação automática**: um nó que cai sobre uma barra ou um arco (por clique, por coordenadas ou ao ser movido) passa a ficar ligado a ele; sobre outro nó, os dois se fundem. Carga ou apoio num nó sem barra é erro e impede a análise.

No editor de um **nó**: coordenadas, **rótula no nó**, apoio (livre, 1º gênero vertical ou horizontal, 2º gênero, engaste ou combinação livre de X, Y e rotação), molas, recalques e ações no nó (forças Fx, Fy e momento Mz).

**Simbologia**: os símbolos seguem as publicações técnicas e ficam sempre **fora das barras** — triângulos e engastes no lado livre do nó, molas de translação do lado oposto às barras, **mola à rotação em espiral**, rigidez escrita junto da mola. O **recalque** é uma seta vermelha no sentido do deslocamento imposto, com o valor (por exemplo, 10 mm).

**Rótulas**: pelo nó (todas as barras que chegam a ele ficam rotuladas; desenho: uma bolinha vazia única no nó) ou pela extremidade de uma barra (só ela fica rotulada; desenho: bolinha vazia na ponta da barra, afastada do nó — como um tirante preso a um pilar contínuo). Nó sem rótula é desenhado como bolinha cheia.

No editor de uma **barra ou arco**: comportamento, seção transversal, rótulas, cargas distribuídas (uniformes ou lineares; vertical ou horizontal global, por comprimento ou por projeção; normal ou tangente ao eixo), variação de temperatura das faces e inserção de nó.

- **Comportamento da barra**: **Pórtico** (EA e EI), **Treliça** (só esforço normal, tirante ou escora: só EA, sempre birrotulada) ou **Inextensível** (só flexão: só EI). Arcos aceitam Pórtico e Inextensível.
- **Temperatura**: variação na face externa (+y local: topo da barra desenhada da esquerda para a direita, extradorso do arco) e na interna (−y). Parte uniforme = média; gradiente = (interna − externa)/h.

Em **Seções** (na árvore do modelo): seção transversal com módulo de elasticidade, coeficiente de dilatação α (padrão 1,0×10⁻⁵/°C) e a geometria — retangular, circular, genérica (A e I) ou **rigidez direta** (EA e EI digitados).

Os resultados aparecem nas abas sob o desenho (**Reações de apoio, Esforço normal, Esforço cortante, Momento fletor, Deformada**). Nas vistas N, Q e M, as reações aparecem junto do diagrama (caixa Reações), o maior valor positivo e o maior negativo ficam marcados com "máx" e "mín", e os valores dos dois lados de um salto ficam cada um do lado da sua barra. Passando o cursor sobre a estrutura, um balão mostra N, Q, M e os deslocamentos no ponto. Avisos e erros da análise ficam listados a partir da barra de status.

As cargas distribuídas em direção global são desenhadas em **faixas retas** (a vertical acima do elemento, a horizontal ao lado), com a altura das setas proporcional à intensidade por metro de projeção. A opção **Cargas sobre o eixo** volta ao desenho antigo.

O modelo fica gravado no navegador automaticamente; **Salvar** e **Abrir** trabalham com arquivos `.json` (versão 3; arquivos das versões 1 e 2 abrem e são convertidos). Novo, Abrir e Exemplos pedem confirmação na própria página quando há alterações. **Exportar** gera a imagem da vista atual (PNG) e a tabela de esforços e deslocamentos (CSV com `;` e vírgula decimal, pronta para planilhas).

## Arcos

**Entre dois nós** (padrão): escolha o nó inicial e o final (clicando no desenho ou digitando as coordenadas), a **altura do arco** f — medida na vertical a partir da corda, no meio do vão — e a forma: **parábola**, **arco circular** ou **catenária**. As três aceitam nascenças em níveis diferentes (o arco circular, enquanto a curva continuar sendo função de x). A equação é gerada sozinha, o arco fica preso aos nós e é refeito quando uma nascença se move.

**Tabela de coordenadas**: pontos (x, y) em ordem, digitados ou clicados no desenho. O **comprimento** de cada trecho até o ponto seguinte é opcional: vazio, o trecho é reto (a menor distância entre os pontos); maior que a distância, vira um arco de circunferência com esse comprimento, curvado para cima.

**Equação y = f(x)**: escolha a **natureza da função** — polinomial de grau n, senoidal, exponencial, logarítmica, cosseno hiperbólico (catenária) ou livre — e informe os parâmetros; a equação é montada e mostrada. Na livre, digite y = f(x) em coordenadas globais (metros), x inicial e x final (x inicial < x final). Em todos os modos, o **número de segmentos** de cálculo vai de 4 a 200 (padrão 40).

**Linha de pressões** (arco funicular): a geometria em que o arco fica **só com esforço normal** sob as cargas informadas — carga por projeção (linear), peso próprio por comprimento e forças concentradas, todas no sentido da gravidade — com altura f no meio do vão: y = corda + M₀(x)/H, H = M₀(meio)/f. Carga uniforme dá a parábola; força no meio, o triângulo; peso próprio, a catenária (por iteração). As cargas e os apoios de 2º gênero podem ser aplicados no próprio arco, e a análise confirma M ≈ 0.

Sintaxe aceita na equação: `x`, números com vírgula ou ponto (`2,5` ou `2.5`), `pi`, `e`, os operadores `+ - * / ^` e as funções `sqrt sin cos tan asin acos atan sinh cosh tanh exp ln log abs` (`log` é base 10), além de `tabela(x; x0 y0; x1 y1; …)`, a curva suave (spline cúbica natural) pelos pontos listados. A multiplicação precisa do `*`: escreva `2*x`, não `2x`. Equações com salto (como `x/abs(x)`) são recusadas.

```
4*5*x*(20-x)/20^2          parábola com vão de 20 m e altura do arco de 5 m
sqrt(25-x^2)                semicírculo de raio 5 m (x de -5 a 5)
-10*cosh(x/10)              catenária invertida
```

Arco triarticulado: crie o arco, insira um nó no fecho (editor do arco → Inserir nó), selecione esse nó e marque **Rótula no nó**. Arco atirantado: ligue as nascenças com uma barra de **Treliça** e apoie uma delas num apoio de 1º gênero.

### Como o arco é calculado

A curva é dividida em trechos retos de **mesmo comprimento de arco** (o que funciona inclusive com tangente vertical nas nascenças, como no semicírculo), e cada trecho é um elemento de pórtico. Nos diagramas, N e Q são obtidos projetando a resultante de cada seção na **tangente real da curva**, e não na direção do trecho reto, o que evita o serrilhado da poligonal.

## Linhas de influência e trem-tipo

Em **Análises → Linhas de influência e trem-tipo** (na árvore):

- **Efeito**: reação de apoio (Rx, Ry ou Mz) ou esforço N, Q ou M numa seção de barra ou arco.
- **Caminho da carga móvel**: as barras e arcos por onde passa a força unitária vertical (precisam avançar em x sem se sobrepor; o padrão é a viga do pórtico ou o arco, sem pilares nem tirante).
- **Desenho**: a LI aparece sob a estrutura, com as ordenadas positivas no sentido da força (como a deformada de Müller-Breslau), sinais + e − nas áreas e os valores nos extremos e nos saltos.
- **Trem-tipo**: forças concentradas com as distâncias entre si e carga distribuída q (padrão 3 × 100 kN a cada 1,5 m e q = 10 kN/m). O programa coloca as forças na posição mais desfavorável, nos dois sentidos, e q só nas áreas de sinal favorável; mostra o valor máximo e o mínimo e desenha a posição do veículo sobre a estrutura.

## Convenções e unidades

- Eixos globais: X para a direita, Y para cima, rotação anti-horária positiva. Cargas gravitacionais têm sinal negativo.
- Eixo local de cada barra: x do nó inicial para o final; y a 90° no sentido anti-horário. Arcos sempre da esquerda para a direita.
- **N > 0**: tração. **Q > 0**: gira o trecho no sentido horário. **M > 0**: traciona a fibra do lado −y local (a fibra inferior de uma viga desenhada da esquerda para a direita, a face interna de um arco). O diagrama de momento é desenhado **do lado tracionado**.
- Entrada: m, kN, kN/m, kN·m; E em GPa; dimensões de seção em cm (A em cm², I em cm⁴); EA em kN e EI em kN·m² na rigidez direta; molas em kN/m e kN·m/rad; recalques em mm e rad; temperaturas em °C. Saída: kN, kN·m, deslocamentos em mm.

## Exemplos

No menu **Exemplos**: viga biapoiada, pórtico plano, arco parabólico biarticulado, arco triarticulado, arco atirantado, **arco triarticulado com carga em faixa** (vão 6 m, altura 1,5 m, q = 10 kN/m por projeção: H = 30 kN) e **pórtico de duas águas com tirantes** (pilares e águas inextensíveis, tirantes de treliça com rótula nas pontas, 10 kN/m na água esquerda, 5 kN/m no pilar direito e recalque de 1 cm no apoio esquerdo — as cargas da figura de origem são simbólicas).

## Limitações desta versão

Análise linear elástica de primeira ordem, teoria de Euler–Bernoulli (sem deformação por cortante). Ainda não há: apoios inclinados, casos e combinações de carga, peso próprio automático, seção variável. A carga móvel das linhas de influência é só vertical.

## Validação

O núcleo de cálculo é verificado por testes automáticos contra soluções analíticas, entre eles:

- vigas biapoiada, engastada, biengastada, com carga triangular e Gerber; recalque de apoio; apoio elástico;
- treliça e pórtico plano; detecção de estrutura hipostática;
- arco parabólico de 6 m com força no fecho: biapoiado, triarticulado e biarticulado (empuxo comparado com a quadratura do método das forças), pelos três caminhos de criação do nó do fecho;
- arco parabólico triarticulado e biarticulado sob carga uniforme por projeção (H = qL²/8f);
- arco semicircular bi e triarticulado com carga concentrada no fecho (H = P/π e H = P/2);
- arco circular sob pressão normal (N = −pR) e catenária sob peso próprio (M ≈ 0);
- barra de treliça igual à barra de pórtico birrotulada; pórtico biengastado inextensível contra a solução do método dos deslocamentos;
- viga com EI digitado (flecha 5qL⁴/384EI); temperatura: biapoiada com gradiente, biengastada com aquecimento uniforme e com gradiente, arco biarticulado aquecido (quadratura);
- continuidade de N nos nós internos de arcos divididos; extremos exatos (M onde Q = 0);
- convergência do momento máximo com o número de segmentos;
- arcos por tabela de coordenadas (comprimento do trecho conferido) e equações de cada natureza;
- linha de pressões: parábola sob carga uniforme, triângulo sob força concentrada, catenária sob peso próprio, nascenças em níveis diferentes, e M ≈ 0 na análise do arco gerado;
- linhas de influência: reação e momento na viga biapoiada, salto do cortante na seção, viga contínua (Müller-Breslau), empuxo do arco triarticulado (L/4f) e trem-tipo (M máx = 725 kN·m na viga de 10 m).

## Desenvolvimento

Requisitos: Node.js 20 ou superior.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

```bash
npm run smoke
```

```bash
npm run build:artifact
```

`npm run dev` abre o servidor de desenvolvimento; `npm test` roda os testes; `npm run build` gera `docs/index.html`; `npm run smoke` abre o arquivo gerado no Chromium (Playwright) e confere os exemplos, os fluxos de modelagem (nó por coordenadas, arco entre nós, por tabela, por equação e pela linha de pressões, duplicar, Enter e Esc), a árvore do modelo, as explicações suspensas, a simbologia, as faixas de carga, as reações e os extremos nos diagramas, as linhas de influência e o trem-tipo, as exportações, o tema escuro, a tela de celular e a mensagem de estrutura instável; `npm run build:artifact` gera a versão para página hospedada.

Organização do código:

```
src/expr/      interpretador da equação y = f(x) (sem eval)
src/model/     tipos do modelo, operações (ligação de nós, arcos entre nós e por tabela, linha de pressões, duplicação), validação, arquivo JSON, equações prontas, exemplos
src/solver/    elemento de pórtico, solver em perfil (skyline) com reordenação, malha, análise, diagramas, linhas de influência e trem-tipo
src/ui/        interface React + SVG (árvore do modelo, desenho, painéis, simbologia, faixas de carga, rótulos, ajuda)
tests/         testes automáticos (Vitest)
scripts/       teste de ponta a ponta e versão para página hospedada
docs/          aplicação pronta (arquivo único), publicada pelo GitHub Pages
planejamento/  planos de desenvolvimento
app.html       entrada de desenvolvimento (Vite)
index.html     página da raiz: só redireciona para docs/index.html
```
