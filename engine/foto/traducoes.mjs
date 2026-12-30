/** Comandos que não fazem sentido dentro do gQuadro: arquivos do disco, impressão, vídeo… */
export const FORA = [
  /^edit\.(preferences|presets|purge|undo|redo|cut|copy|paste|toggleLastState|fade|checkSpelling|findAndReplaceText|colorSettings|assignProfile|convertToProfile|keyboardShortcuts|menus|toolbar)/,
  /^edit\.(puppetWarp|perspectiveWarp|defineBrushPreset|defineCustomShape)$/, // pedem pontos marcados à mão ou nome
  /^edit\.transform\.(split|removeWarp)/,
  /^image\.(variables|analysis|duplicate|calculations|applyImage|applyDataSet|trap|crop$|mode|adjustments\.matchColor)/,
  /^layer\.(quickExportAsPng|exportAs|layerContentOptions|maskAllObjects|newLayerBasedSlice|videoLayers|lockLayers|renameLayer)/,
  /^layer\.new\.(artboard|frame)/,
  /^layer\.layerStyle\.(blendingOptions|createLayer)$/,
  /^layer\.smartFilter\.blendingOptions$/,
  /^layer\.vectorMask\.currentPath$/,
  /^layer\.rasterize\.video$/,
  /^layer\.smartObjects\.(revealInFinder|update|editContents|relink|replaceContents|exportContents|convertToLinked|convertToEmbedded|stackMode|warp|perspectiveWarp|puppetWarp)/,
  /^type\.(antiAlias|openType|updateAll|replaceAll|resolveMissing|loadDefault|saveDefault|createWorkPath|pasteLoremIpsum)/,
  /^select\.(findLayers|isolateLayers|editInQuickMask|loadSelection|saveSelection|transformSelection)/,
  /^filter\.(liquify|vanishingPoint|adaptiveWideAngle|video|distort\.displace|render\.lightingEffects$)/,
];

/** Textos que faltam no catálogo português do PhotoCraft, ou que aqui ficam melhores. */
const pares = `
Contents=Conteúdo|Content Aware=Sensível ao conteúdo|Sampling=Amostragem|Rectangular=Retangular|Margin=Margem|Very High=Muito alta
Rotation Adaptation=Adaptação de rotação|Color Adaptation=Adaptação de cor|Full=Total|Mirror=Espelhar|Output=Saída|Scale X=Escala X|Scale Y=Escala Y
Protect Skin Tones=Proteger tons de pele|Expansion=Expansão|Arc Lower=Arco inferior|Arc Upper=Arco superior|Bend=Curvatura
H Distort=Distorção horizontal|V Distort=Distorção vertical|Projection=Projeção|Cylindrical=Cilíndrica|Spherical=Esférica|Collage=Colagem
Reposition=Reposicionar|Geometric Correction=Correção geométrica|Panorama=Panorama|Stack=Pilha|Seamless Tones=Tons contínuos
Legacy=Modo antigo|In Black=Entrada: preto|Gamma=Gama|In White=Entrada: branco|Out Black=Saída: preto|Out White=Saída: branco|Tint Color=Cor do tom
Warming85=Aquecimento (85)|Warming L B A=Aquecimento (LBA)|Warming81=Aquecimento (81)|Cooling80=Resfriamento (80)|Cooling L B B=Resfriamento (LBB)|Cooling82=Resfriamento (82)
Violet=Violeta|Sepia=Sépia|Deep Red=Vermelho profundo|Deep Blue=Azul profundo|Deep Emerald=Esmeralda profundo|Deep Yellow=Amarelo profundo|Underwater=Subaquático
Lut=Visual|Warm=Quente|Cool=Frio|Teal Orange=Azul e laranja (cinema)|Bleach Bypass=Sem branqueamento|Faded Film=Filme desbotado|Day For Night=Dia virando noite|Mono Contrast=Preto e branco contrastado|Cross Process=Processo cruzado
Shadow Amount=Sombras: quantidade|Shadow Tone=Sombras: tons|Shadow Radius=Sombras: raio|Highlight Amount=Realces: quantidade|Highlight Tone=Realces: tons|Highlight Radius=Realces: raio
Midtone=Contraste dos tons médios|Black Clip=Corte do preto|White Clip=Corte do branco|Strength=Intensidade|Shadow=Sombra|Highlight=Realce|Intensity=Intensidade|Neutralize=Neutralizar
Fuzziness=Tolerância|Nearest=Mais próximo|Lanczos=Lanczos|Anchor=Âncora|Top Left=Acima, à esquerda|Top Right=Acima, à direita|Bottom Left=Abaixo, à esquerda|Bottom Right=Abaixo, à direita
Cw=Sentido horário|Ccw=Sentido anti-horário|Based On=Com base em|Merged Only=Só a imagem mesclada|Inner=Interno|Outer=Externo|Pillow=Almofada|Technique=Técnica|Chisel Hard=Cinzel duro|Chisel Soft=Cinzel suave
Contour=Contorno|Contour Range=Alcance do contorno|Texture Scale=Textura: escala|Texture Depth=Textura: profundidade|Texture Invert=Inverter textura|Texture Link=Prender textura à camada|Up=Para cima|Down=Para baixo|Softer=Mais suave|Precise=Preciso
Link=Prender à camada|Phase X=Deslocar X|Phase Y=Deslocar Y|Knocks Out=A camada recorta a sombra|Horizontal Distortion=Distorção horizontal|Vertical Distortion=Distorção vertical
Localized=Só perto das amostras|Intersect=Interseção|Softness=Suavidade|Skew X=Inclinar X|Skew Y=Inclinar Y|Dx=Mover X|Dy=Mover Y|Reference=Referência
Curve Highlights=Curva: realces|Curve Lights=Curva: claros|Curve Darks=Curva: escuros|Curve Shadows=Curva: sombras|Grade Blending=Gradação: mistura|Grade Balance=Gradação: equilíbrio
Sharpen Amount=Nitidez: quantidade|Sharpen Radius=Nitidez: raio|Sharpen Detail=Nitidez: detalhe|Sharpen Masking=Nitidez: máscara|Noise Luminance=Ruído: luminância|Noise Luminance Detail=Ruído: detalhe|Noise Color=Ruído: cor|Noise Color Detail=Ruído: detalhe da cor
Grain Amount=Grão: quantidade|Grain Size=Grão: tamanho|Grain Roughness=Grão: aspereza|Vignette Amount=Vinheta: quantidade|Vignette Midpoint=Vinheta: ponto médio|Vignette Roundness=Vinheta: arredondamento|Vignette Feather=Vinheta: difusão|Vignette Highlights=Vinheta: realces|Vignette Style=Vinheta: estilo
Seed=Variação|Generic=Genérico|Correct Distortion=Corrigir distorção|Correct Vignette=Corrigir vinheta|Correct C A=Corrigir aberração cromática|Auto Scale=Escala automática|Distortion=Distorção|Red Cyan=Vermelho/ciano|Blue Yellow=Azul/amarelo|Edge Extension=Estender bordas
Hexagon=Hexágono|Triangle=Triângulo|Pentagon=Pentágono|Heptagon=Heptágono|Octagon=Octógono|Blade Curvature=Curvatura da lâmina|Depth Map=Mapa de profundidade|Focal Distance=Distância focal|Distribution=Distribuição|Gaussian=Gaussiana|Monochromatic=Monocromático
Spin=Girar|Center X=Centro X|Center Y=Centro Y|Circle=Círculo|Ring=Anel|Star=Estrela|Edge Only=Só as bordas|Overlay Edge=Sobrepor bordas|Radius X=Raio X|Radius Y=Raio Y|Focus=Foco|Transition=Transição|Speed=Velocidade|Taper=Afunilar
Start X=Início X|Start Y=Início Y|End X=Fim X|End Y=Fim Y|Blur Angle=Ângulo do desfoque|Stretch=Esticar|Undefined Areas=Áreas sem imagem|Wrap=Dar a volta|Rectangular To Polar=Retangular para polar|Polar To Rectangular=Polar para retangular
Horizontal Only=Só horizontal|Vertical Only=Só vertical|Generators=Geradores|Wavelength Min=Comprimento de onda mín.|Wavelength Max=Comprimento de onda máx.|Amplitude Min=Amplitude mín.|Amplitude Max=Amplitude máx.|Sine=Seno|Ridges=Cristas
Pond Ripples=Ondas na água|Out From Center=Para fora do centro|Around Center=Em volta do centro|Reduce Color Noise=Reduzir ruído de cor|Sharpen Details=Realçar detalhes|Remove Jpeg Artifact=Remover marcas de JPEG|Preserve Details=Preservar detalhes
Max Radius=Raio máximo|Channel1=Ângulo do canal 1|Channel2=Ângulo do canal 2|Channel3=Ângulo do canal 3|Channel4=Ângulo do canal 4|Cell Size=Tamanho da célula
Fine Dots=Pontos finos|Medium Dots=Pontos médios|Grainy Dots=Pontos granulados|Coarse Dots=Pontos grossos|Short Lines=Linhas curtas|Medium Lines=Linhas médias|Long Lines=Linhas longas|Short Strokes=Traços curtos|Medium Strokes=Traços médios|Long Strokes=Traços longos
Flame Type=Tipo de chama|One Flame Along Path=Uma chama ao longo da linha|Multiple Flames Along Path=Várias ao longo da linha|Multiple Flames Path Directions=Várias, na direção da linha|Multiple Flames Various Length=Várias, com alturas diferentes|Candle Light=Luz de vela|Multiple Flames One Direction=Várias, na mesma direção
Length=Comprimento|Randomize Length=Variar comprimento|Interval=Intervalo|Adjust Interval For Loops=Ajustar intervalo em voltas|Use Custom Color=Usar cor própria|Custom Color=Cor própria|Turbulent=Turbulência|Jag=Irregularidade|Flame Lines=Linhas da chama|Flame Bottom Alignment=Alinhamento da base|Flame Style=Estilo da chama|Violent=Violenta|Flat=Plana|Flame Shape=Formato da chama
Parallel=Paralela|To Center=Para o centro|Spread=Expansão|Oval=Oval|Pointed=Pontuda|Randomize Shapes=Variar formatos|Draft=Rascunho|Fine=Fina
Frame=Moldura|Vine With Flowers=Trepadeira com flores|Vine With Leaves=Trepadeira com folhas|Ivy=Hera|Roses=Rosas|Daisies=Margaridas|Berries=Frutinhas|Bamboo=Bambu|Waves=Ondas|Zigzag=Zigue-zague|Rope=Corda|Scallops=Conchas|Double Line=Linha dupla|Snowflakes=Flocos de neve|Stars=Estrelas|Hearts=Corações
Arrangement=Arranjo|Thickness=Espessura|Vine Color=Cor do ramo|Flower Color=Cor da flor|Leaf Color=Cor da folha|Leaf Size=Tamanho da folha|Flower Size=Tamanho da flor|Fade=Esmaecer
Base Tree Type=Tipo de árvore|Light Direction=Direção da luz|Leaves Amount=Quantidade de folhas|Leaves Size=Tamanho das folhas|Branches Height=Altura dos galhos|Branches Thickness=Espessura dos galhos|Default Leaves=Folhas padrão|Leaves Color=Cor das folhas|Custom Branch Color=Cor própria nos galhos|Use Custom Leaves=Cor própria nas folhas|Branches Color=Cor dos galhos|Flat Shading=Sem sombreado
Prime35=35 mm fixa|Prime105=105 mm fixa|Movie Prime=Lente de cinema|Zoom50300=Zoom 50–300 mm|Darken Only=Só escurecer|Lighten Only=Só clarear|Anisotropic=Anisotrópica|Blocks=Blocos|Pyramids=Pirâmides|Depth Mode=Profundidade por|Random=Aleatória|Level Based=Brilho|Solid Front Faces=Faces lisas|Mask Incomplete Blocks=Esconder blocos incompletos
Stylization=Estilização|Cleanliness=Limpeza|Bristle Detail=Detalhe das cerdas|Lighting=Iluminação|Shine=Brilho|Max Offset=Deslocamento máx.|Unaltered=Imagem original|Lower=Inferior|Upper=Superior|Blast=Rajada|Stagger=Escalonado|From Right=Da direita|From Left=Da esquerda
Kernel=Matriz|Input Mode=Entrada|Rgb=RGB|Hsb=HSB|Hsl=HSL|Row Order=Ordem da saída|Squareness=Quadratura|Zoom=Zoom|Name=Nome|Sampled Colors=Cores amostradas|Out Of Gamut=Fora do gamut|Pattern=Padrão
Foreground=Cor de frente|Background=Cor de fundo|Default=Padrão|Style=Estilo|Tint=Tingir|Vibrance=Vibração|Lightness=Luminosidade|Hue=Matiz|Colorize=Colorir
menu Type=Texto|menu Color Lookup=Visuais prontos|layer.newAdjustmentLayer.colorLookup=Visuais prontos|image.adjustments.colorLookup=Visuais prontos|image.canvasSize=Tamanho da tela|image.imageRotation.flipCanvasHorizontal=Inverter na horizontal|image.imageRotation.flipCanvasVertical=Inverter na vertical|image.adjustments.vibrance=Vibração|layer.rasterize.type=Texto|Color Lookup=Visuais prontos
Smooth Selection=Suavizar seleção|Feather Selection=Difundir seleção|Expand Selection=Expandir seleção|Contract Selection=Contrair seleção|Border Selection=Borda da seleção|Hide Layer=Esconder camada|Delete Hidden Layers=Excluir camadas escondidas
Auto-Align Layers=Alinhar camadas automaticamente|Background Eraser=Borracha de fundo|Clear Layer Style=Limpar estilo da camada|Color Replacement=Substituir cor|Clear=Limpar|Create Layers=Criar camadas|Cut Pixels=Recortar pixels|Delete Layer=Excluir camada|Delete Layers=Excluir camadas|Delete Vector Mask=Excluir máscara vetorial
Duplicate Layer=Duplicar camada|Duplicate Layers=Duplicar camadas|Convert to Working RGB=Converter para RGB|Fill Path=Preencher demarcador|Stroke Path=Contornar demarcador|From Transparency=Máscara da transparência|Free Transform=Transformar|Layer From Background=Camada a partir do fundo|Layer Via Copy=Camada por cópia|Layer Via Cut=Camada por recorte
Magic Eraser=Borracha mágica|Make Selection=Criar seleção|Mixer Brush=Pincel misturador|Mode Change=Mudança de modo|Modify Adjustment=Mudar ajuste|Move Selected Pixels=Mover seleção|New Color Fill Layer=Nova cor sólida|New Gradient Fill Layer=Novo degradê|New Pattern Fill Layer=Novo padrão|New Shape Layer=Nova forma|New Type Layer=Novo texto|Paste Layer Style=Colar estilo da camada
Place=Colocar imagem|Open=Abrir|Move=Mover|Reorder Layers=Reordenar camadas|Rename Layer=Renomear camada|Rotate Canvas=Girar imagem|Merge Down=Mesclar para baixo|Release Clipping Mask=Soltar máscara de corte|Add Layer Mask=Adicionar máscara|Apply Layer Mask=Aplicar máscara
Transform Selection=Transformar seleção|Stamp Visible=Carimbar visíveis|Rasterize Type=Rasterizar texto|Rasterize Shape=Rasterizar forma|Elliptical Marquee=Seleção elíptica|Rectangular Marquee=Seleção retangular
Object Selection=Selecionar objeto|Quick Selection=Seleção rápida|Remove Background=Remover fundo|History Brush=Pincel do histórico|Black & White=Preto e branco|Hard Mix=Mistura sólida|Pass Through=Atravessar
Pencil Width=Largura do lápis|Stroke Pressure=Pressão do traço|Paper Brightness=Brilho do papel|Colored Pencil=Lápis de cor|Artistic=Artístico|Number Of Levels=Número de níveis|Edge Simplicity=Simplicidade das bordas|Edge Fidelity=Fidelidade das bordas|Cutout=Recorte de papel
Brush Detail=Detalhe do pincel|Dry Brush=Pincel seco|Highlight Area=Área de realce|Film Grain=Granulado de filme|Fresco=Afresco|Glow Size=Tamanho do brilho|Glow Brightness=Intensidade do brilho|Neon Glow=Brilho neon|Brush Type=Tipo de pincel|Simple=Simples|Light Rough=Áspero claro|Dark Rough=Áspero escuro|Wide Sharp=Largo e nítido|Wide Blurry=Largo e borrado|Sparkle=Cintilante|Paint Daubs=Pinceladas
Stroke Size=Tamanho do traço|Stroke Detail=Detalhe do traço|Palette Knife=Espátula|Highlight Strength=Intensidade do realce|Smoothness=Suavidade|Plastic Wrap=Plástico|Edge Thickness=Espessura das bordas|Edge Intensity=Intensidade das bordas|Posterization=Posterização|Poster Edges=Bordas de pôster|Stroke Length=Comprimento do traço|Brick=Tijolo|Burlap=Juta|Sandstone=Arenito|Scaling=Escala|Relief=Relevo|Rough Pastels=Pastel seco
Smudge Stick=Esfuminho|Definition=Definição|Sponge=Esponja|Texture Coverage=Cobertura da textura|Underpainting=Pintura de base|Shadow Intensity=Intensidade da sombra|Watercolor=Aquarela|Edge Width=Largura das bordas|Edge Brightness=Brilho das bordas|Accented Edges=Bordas acentuadas|Brush Strokes=Traços de pincel|Direction Balance=Equilíbrio da direção|Angled Strokes=Traços em ângulo|Crosshatch=Hachura cruzada
Black Intensity=Intensidade do preto|White Intensity=Intensidade do branco|Dark Strokes=Traços escuros|Dark Intensity=Intensidade do escuro|Light Intensity=Intensidade do claro|Ink Outlines=Contornos a tinta|Spray Radius=Raio do borrifo|Spatter=Respingos|Stroke Direction=Direção do traço|Right Diagonal=Diagonal direita|Left Diagonal=Diagonal esquerda|Sprayed Strokes=Traços borrifados|Stroke Width=Largura do traço|Sumi-e=Sumi-ê
Graininess=Granulação|Glow Amount=Quantidade de brilho|Clear Amount=Quantidade de claro|Diffuse Glow=Brilho difuso|Frosted=Fosco|Tiny Lens=Lentes pequenas|Glass=Vidro|Ripple Size=Tamanho das ondas|Ripple Magnitude=Força das ondas|Ocean Ripple=Ondas do mar|Bas Relief=Baixo-relevo|Sketch=Esboço|Charcoal Area=Área de carvão|Chalk Area=Área de giz|Charcoal Thickness=Espessura do carvão|Light Dark Balance=Equilíbrio claro/escuro
Foreground Level=Nível da cor de frente|Background Level=Nível da cor de fundo|Pattern Type=Tipo de padrão|Dot=Ponto|Image Balance=Equilíbrio da imagem|Darkness=Escuridão|Fiber Length=Comprimento da fibra|Glowing Edges=Bordas brilhantes|Crack Spacing=Espaço entre rachaduras|Crack Depth=Profundidade das rachaduras|Crack Brightness=Brilho das rachaduras|Craquelure=Craquelado|Grain Type=Tipo de grão
Sprinkles=Salpicos|Clumped=Agrupado|Contrasty=Contrastado|Enlarged=Ampliado|Stippled=Pontilhado|Speckle=Manchado|Tile Size=Tamanho do ladrilho|Grout Width=Largura do rejunte|Lighten Grout=Clarear rejunte|Mosaic Tiles=Ladrilhos de mosaico|Square Size=Tamanho do quadrado|Patchwork=Retalhos|Border Thickness=Espessura da borda|Stained Glass=Vitral|Texturizer=Texturizador
Stretch To Fit=Esticar para caber|Repeat Edge Pixels=Repetir bordas|Set To Background=Usar cor de fundo|Set To Transparent=Deixar transparente|Wrap Around=Dar a volta`;

export const NOMES = Object.fromEntries(
  pares.trim().split(/[|\n]/).map((par) => {
    const corte = par.indexOf("=");
    return [par.slice(0, corte), par.slice(corte + 1)];
  })
);
