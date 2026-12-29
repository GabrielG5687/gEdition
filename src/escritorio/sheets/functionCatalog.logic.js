import { FUNCTION_NAMES, localName, otherNames } from "./formulas.js";

/**
 * Lista de fórmulas que o Planilhas calcula, para a janela "Fórmulas disponíveis".
 * Cada linha: [nome interno, argumentos, o que faz, exemplo]. O teste garante que toda
 * função do motor está aqui e que todo exemplo calcula.
 */
const GROUPS = [
  [
    "Mais usadas",
    [
      ["SUM", "valores", "Soma os números", "SOMA(A1:A4)"],
      ["AVERAGE", "valores", "Média dos números", "MÉDIA(A1:A4)"],
      ["COUNT", "valores", "Conta quantos são números", "CONT.NÚM(A1:A4)"],
      [
        "COUNTA",
        "valores",
        "Conta as células preenchidas",
        "CONT.VALORES(B1:B4)",
      ],
      ["MAX", "valores", "Maior número", "MÁXIMO(A1:A4)"],
      ["MIN", "valores", "Menor número", "MÍNIMO(A1:A4)"],
      [
        "IF",
        "condição; se verdadeiro; se falso",
        "Escolhe entre dois resultados",
        'SE(A1>=10;"Aprovado";"Reprovado")',
      ],
      [
        "SUMIF",
        "intervalo; critério; [intervalo a somar]",
        "Soma só o que atende a um critério",
        'SOMASE(B1:B4;"Papel";A1:A4)',
      ],
      [
        "COUNTIF",
        "intervalo; critério",
        "Conta o que atende a um critério",
        'CONT.SE(A1:A4;">15")',
      ],
      [
        "VLOOKUP",
        "valor; tabela; nº da coluna; [aproximado]",
        "Procura na primeira coluna e traz outra coluna da mesma linha. Use FALSO para achar o valor exato",
        "PROCV(20;A1:B4;2;FALSO)",
      ],
    ],
  ],
  [
    "Matemática",
    [
      ["PRODUCT", "valores", "Multiplica os números", "MULT(A1:A3)"],
      [
        "SUMIFS",
        "intervalo a somar; intervalo 1; critério 1; …",
        "Soma o que atende a vários critérios",
        'SOMASES(A1:A4;B1:B4;"Papel";A1:A4;">15")',
      ],
      [
        "SUMPRODUCT",
        "intervalo 1; intervalo 2; …",
        "Multiplica linha a linha e soma tudo",
        "SOMARPRODUTO(A1:A4;C1:C4)",
      ],
      [
        "ROUND",
        "número; casas",
        "Arredonda para o mais próximo",
        "ARRED(2,567;2)",
      ],
      [
        "ROUNDUP",
        "número; casas",
        "Arredonda afastando do zero",
        "ARREDONDAR.PARA.CIMA(2,561;2)",
      ],
      [
        "ROUNDDOWN",
        "número; casas",
        "Arredonda em direção ao zero",
        "ARREDONDAR.PARA.BAIXO(2,569;2)",
      ],
      [
        "TRUNC",
        "número; [casas]",
        "Corta as casas decimais sem arredondar",
        "TRUNCAR(8,9)",
      ],
      [
        "INT",
        "número",
        "Arredonda para baixo até o número inteiro",
        "INT(8,9)",
      ],
      [
        "CEILING",
        "número; [múltiplo]",
        "Arredonda para cima até um múltiplo",
        "TETO(22;5)",
      ],
      [
        "FLOOR",
        "número; [múltiplo]",
        "Arredonda para baixo até um múltiplo",
        "ARREDMULTB(22;5)",
      ],
      ["ABS", "número", "Valor sem o sinal", "ABS(-7)"],
      [
        "SIGN",
        "número",
        "1 se positivo, -1 se negativo, 0 se zero",
        "SINAL(-7)",
      ],
      ["MOD", "número; divisor", "Resto da divisão", "MOD(10;3)"],
      ["POWER", "número; expoente", "Eleva à potência", "POTÊNCIA(2;10)"],
      ["SQRT", "número", "Raiz quadrada", "RAIZ(81)"],
      ["EXP", "número", "Número e elevado à potência", "EXP(1)"],
      ["LN", "número", "Logaritmo natural", "LN(10)"],
      [
        "LOG",
        "número; [base]",
        "Logaritmo na base informada (10 se vazia)",
        "LOG(8;2)",
      ],
      ["LOG10", "número", "Logaritmo na base 10", "LOG10(1000)"],
      ["PI", "", "Valor de pi", "PI()"],
      ["RAND", "", "Número ao acaso entre 0 e 1", "ALEATÓRIO()"],
      [
        "RANDBETWEEN",
        "mínimo; máximo",
        "Número inteiro ao acaso entre dois valores",
        "ALEATÓRIOENTRE(1;100)",
      ],
    ],
  ],
  [
    "Estatística",
    [
      [
        "COUNTBLANK",
        "intervalo",
        "Conta as células vazias",
        "CONTAR.VAZIO(A1:A6)",
      ],
      [
        "COUNTIFS",
        "intervalo 1; critério 1; …",
        "Conta o que atende a vários critérios",
        'CONT.SES(B1:B4;"Papel";A1:A4;">15")',
      ],
      [
        "AVERAGEIF",
        "intervalo; critério; [intervalo da média]",
        "Média do que atende a um critério",
        'MÉDIASE(B1:B4;"Papel";A1:A4)',
      ],
      [
        "AVERAGEIFS",
        "intervalo da média; intervalo 1; critério 1; …",
        "Média do que atende a vários critérios",
        'MÉDIASES(A1:A4;B1:B4;"Papel")',
      ],
      [
        "MAXIFS",
        "intervalo; intervalo 1; critério 1; …",
        "Maior número entre os que atendem aos critérios",
        'MÁXIMOSES(A1:A4;B1:B4;"Papel")',
      ],
      [
        "MINIFS",
        "intervalo; intervalo 1; critério 1; …",
        "Menor número entre os que atendem aos critérios",
        'MÍNIMOSES(A1:A4;B1:B4;"Papel")',
      ],
      [
        "LARGE",
        "intervalo; posição",
        "O 1º, 2º, 3º… maior número",
        "MAIOR(A1:A4;2)",
      ],
      [
        "SMALL",
        "intervalo; posição",
        "O 1º, 2º, 3º… menor número",
        "MENOR(A1:A4;2)",
      ],
      [
        "RANK",
        "número; intervalo; [ordem]",
        "Posição do número na lista. Ordem 1 começa pelo menor",
        "ORDEM(A1;A1:A4)",
      ],
      ["MEDIAN", "valores", "Valor do meio", "MED(A1:A4)"],
      ["MODE", "valores", "Número que mais se repete", "MODO(A1:A4)"],
      ["STDEV", "valores", "Desvio padrão de uma amostra", "DESVPAD(A1:A4)"],
      [
        "STDEV.S",
        "valores",
        "Desvio padrão de uma amostra (nome atual)",
        "DESVPAD.A(A1:A4)",
      ],
      [
        "STDEV.P",
        "valores",
        "Desvio padrão da população inteira",
        "DESVPAD.P(A1:A4)",
      ],
      ["VAR", "valores", "Variância de uma amostra", "VAR(A1:A4)"],
      [
        "SUBTOTAL",
        "código; intervalo",
        "Soma (9), média (1), contagem (2) e outras, sem contar outros subtotais. Com 109, 101…, pula as linhas ocultas",
        "SUBTOTAL(9;A1:A4)",
      ],
      [
        "AGGREGATE",
        "código; opção; intervalo; [posição]",
        "Como SUBTOTAL, e pode ignorar erros (opção 6) e linhas ocultas (opção 5)",
        "AGREGAR(9;6;A1:A4)",
      ],
      [
        "QUARTILE",
        "intervalo; quarto",
        "Valor que separa cada quarto da lista (0 a 4)",
        "QUARTIL(A1:A4;1)",
      ],
      [
        "PERCENTILE",
        "intervalo; percentual",
        "Valor abaixo do qual fica aquela parte da lista",
        "PERCENTIL(A1:A4;0,9)",
      ],
      [
        "CORREL",
        "intervalo 1; intervalo 2",
        "Quanto dois conjuntos andam juntos, de -1 a 1",
        "CORREL(A1:A4;C1:C4)",
      ],
      [
        "COVAR",
        "intervalo 1; intervalo 2",
        "Covariância entre dois conjuntos",
        "COVAR(A1:A4;C1:C4)",
      ],
      [
        "FREQUENCY",
        "dados; limites",
        "Conta quantos valores caem em cada faixa. Ocupa várias células",
        "FREQUÊNCIA(A1:A4;{15;25})",
      ],
    ],
  ],
  [
    "Listas e tabelas",
    [
      [
        "FILTER",
        "tabela; condição; [se vazio]",
        "Traz só as linhas que atendem à condição",
        'FILTRO(A1:C4;B1:B4="Papel")',
      ],
      [
        "SORT",
        "tabela; [coluna]; [ordem]; [por coluna]",
        "Ordena por uma coluna. Ordem 1 é crescente e -1, decrescente",
        "CLASSIFICAR(A1:C4;2;1)",
      ],
      [
        "SORTBY",
        "tabela; intervalo 1; ordem 1; …",
        "Ordena pelos valores de outro intervalo",
        "CLASSIFICARPOR(B1:B4;A1:A4;-1)",
      ],
      [
        "UNIQUE",
        "intervalo; [por coluna]; [só os que não repetem]",
        "Tira os repetidos",
        "ÚNICO(B1:B4)",
      ],
      [
        "SEQUENCE",
        "linhas; [colunas]; [início]; [passo]",
        "Gera uma sequência de números",
        "SEQUÊNCIA(10;1;1;1)",
      ],
      ["TRANSPOSE", "intervalo", "Troca linhas por colunas", "TRANSPOR(A1:C3)"],
      [
        "CHOOSECOLS",
        "tabela; coluna 1; coluna 2; …",
        "Traz só algumas colunas. Negativo conta do fim",
        "ESCOLHERCOLS(A1:C4;1;3)",
      ],
      [
        "CHOOSEROWS",
        "tabela; linha 1; linha 2; …",
        "Traz só algumas linhas. Negativo conta do fim",
        "ESCOLHERLINS(A1:C4;1;3)",
      ],
      [
        "EXPAND",
        "tabela; linhas; [colunas]; [preencher com]",
        "Aumenta a tabela até o tamanho pedido",
        "EXPANDIR(A1:B2;5;4;0)",
      ],
      [
        "TEXTSPLIT",
        "texto; separador de colunas; [separador de linhas]; [ignorar vazios]",
        "Divide um texto em várias células",
        'DIVIDIRTEXTO("Ana;TI;Ativo";";")',
      ],
      [
        "WRAPROWS",
        "lista; quantidade; [preencher com]",
        "Quebra uma lista em linhas de tamanho fixo",
        'WRAPROWS(A1:A4;3;"")',
      ],
      [
        "WRAPCOLS",
        "lista; quantidade; [preencher com]",
        "Quebra uma lista em colunas de tamanho fixo",
        'WRAPCOLS(A1:A4;3;"")',
      ],
    ],
    "O resultado ocupa várias células. Deixe livre o espaço abaixo e ao lado; sem espaço, aparece #DESPEJAR!.",
  ],
  [
    "Financeiras",
    [
      [
        "PMT",
        "taxa; parcelas; valor; [valor final]; [tipo]",
        "Valor da parcela de um financiamento",
        "PGTO(1%;12;-1000)",
      ],
      [
        "IPMT",
        "taxa; nº da parcela; parcelas; valor; [valor final]; [tipo]",
        "Juros dentro de uma parcela",
        "IPGTO(1%;1;12;-1000)",
      ],
      [
        "PPMT",
        "taxa; nº da parcela; parcelas; valor; [valor final]; [tipo]",
        "Quanto uma parcela abate da dívida",
        "PPGTO(1%;1;12;-1000)",
      ],
      [
        "PV",
        "taxa; parcelas; valor da parcela; [valor final]; [tipo]",
        "Quanto uma série de parcelas vale hoje",
        "VP(1%;12;-100)",
      ],
      [
        "FV",
        "taxa; parcelas; valor da parcela; [valor inicial]; [tipo]",
        "Quanto haverá no fim dos depósitos",
        "VF(1%;12;-100)",
      ],
      [
        "RATE",
        "parcelas; valor da parcela; valor; [valor final]; [tipo]",
        "Taxa de juros por período",
        "TAXA(12;-100;1000)",
      ],
      [
        "NPER",
        "taxa; valor da parcela; valor; [valor final]; [tipo]",
        "Quantos períodos são necessários",
        "NPER(1%;-100;1000)",
      ],
      [
        "NPV",
        "taxa; valores",
        "Valor presente líquido dos valores a partir do 1º período. O investimento inicial fica fora e é somado depois",
        "VPL(10%;A2:A4)+A1",
      ],
      [
        "IRR",
        "valores; [palpite]",
        "Taxa interna de retorno. Precisa de valores negativos e positivos",
        "TIR({-70;12;35;40})",
      ],
    ],
    "Dinheiro que sai é negativo e dinheiro que entra é positivo.",
  ],
  [
    "Lógica",
    [
      [
        "IFS",
        "condição 1; resultado 1; …",
        "Devolve o resultado da primeira condição verdadeira",
        'SES(A1>50;"Alto";A1>5;"Médio")',
      ],
      [
        "SWITCH",
        "valor; caso 1; resultado 1; …; [padrão]",
        "Compara um valor com vários casos",
        'PARÂMETRO(2;1;"Baixa";2;"Alta";"Outra")',
      ],
      [
        "AND",
        "condição 1; condição 2; …",
        "Verdadeiro se todas forem verdadeiras",
        "E(A1>5;A2>5)",
      ],
      [
        "OR",
        "condição 1; condição 2; …",
        "Verdadeiro se alguma for verdadeira",
        "OU(A1>50;A2>5)",
      ],
      [
        "XOR",
        "condição 1; condição 2; …",
        "Verdadeiro se a quantidade de verdadeiras for ímpar",
        "OUEXCL(A1>50;A2>5)",
      ],
      ["NOT", "condição", "Inverte verdadeiro e falso", "NÃO(A1>50)"],
      [
        "IFERROR",
        "valor; se der erro",
        "Troca qualquer erro por outro valor",
        'SEERRO(A1/0;"Sem dados")',
      ],
      [
        "IFNA",
        "valor; se não achar",
        "Troca só o erro #N/D por outro valor",
        'SENÃODISP(PROCV(99;A1:B4;2;FALSO);"Não achou")',
      ],
    ],
  ],
  [
    "Procura",
    [
      [
        "XLOOKUP",
        "valor; onde procurar; o que trazer; [se não achar]",
        "Procura um valor e traz o item da mesma posição",
        'PROCX("Cola";B1:B4;A1:A4;"Não achou")',
      ],
      [
        "HLOOKUP",
        "valor; tabela; nº da linha; [aproximado]",
        "Procura na primeira linha e traz outra linha da mesma coluna",
        "PROCH(10;A1:C4;2;FALSO)",
      ],
      [
        "INDEX",
        "intervalo; linha; [coluna]",
        "Traz o valor de uma posição do intervalo",
        "ÍNDICE(B1:B4;3)",
      ],
      [
        "MATCH",
        "valor; intervalo; [tipo]",
        "Posição do valor no intervalo. Use 0 para achar o valor exato",
        'CORRESP("Cola";B1:B4;0)',
      ],
      [
        "CHOOSE",
        "posição; opção 1; opção 2; …",
        "Escolhe uma opção pelo número",
        'ESCOLHER(2;"Baixa";"Média";"Alta")',
      ],
      ["ROW", "[célula]", "Número da linha", "LIN(A3)"],
      ["COLUMN", "[célula]", "Número da coluna", "COL(C1)"],
      ["ROWS", "intervalo", "Quantidade de linhas", "LINS(A1:B4)"],
      ["COLUMNS", "intervalo", "Quantidade de colunas", "COLS(A1:B4)"],
    ],
  ],
  [
    "Texto",
    [
      [
        "CONCATENATE",
        "texto 1; texto 2; …",
        "Junta textos",
        'CONCATENAR(B1;" - ";A1)',
      ],
      [
        "CONCAT",
        "textos ou intervalo",
        "Junta textos e intervalos",
        "CONCAT(B1:B4)",
      ],
      [
        "TEXTJOIN",
        "separador; ignorar vazias; textos",
        "Junta textos com um separador",
        'UNIRTEXTO(", ";VERDADEIRO;B1:B4)',
      ],
      ["LEFT", "texto; [quantidade]", "Primeiras letras", "ESQUERDA(B1;3)"],
      ["RIGHT", "texto; [quantidade]", "Últimas letras", "DIREITA(B1;3)"],
      [
        "MID",
        "texto; início; quantidade",
        "Parte do meio do texto",
        "EXT.TEXTO(B1;2;3)",
      ],
      ["LEN", "texto", "Quantidade de caracteres", "NÚM.CARACT(B1)"],
      ["UPPER", "texto", "Tudo em maiúsculas", "MAIÚSCULA(B1)"],
      ["LOWER", "texto", "Tudo em minúsculas", "MINÚSCULA(B1)"],
      [
        "PROPER",
        "texto",
        "Primeira letra de cada palavra em maiúscula",
        'PRI.MAIÚSCULA("ana souza")',
      ],
      [
        "TRIM",
        "texto",
        "Tira os espaços sobrando",
        'ARRUMAR("  Ana   Souza ")',
      ],
      [
        "SUBSTITUTE",
        "texto; de; para; [ocorrência]",
        "Troca um trecho por outro",
        'SUBSTITUIR("10-20";"-";"/")',
      ],
      [
        "REPLACE",
        "texto; início; quantidade; novo texto",
        "Troca pela posição no texto",
        'MUDAR("ABC123";1;3;"X")',
      ],
      [
        "FIND",
        "trecho; texto; [início]",
        "Posição do trecho; diferencia maiúsculas de minúsculas",
        'PROCURAR("p";B2)',
      ],
      [
        "SEARCH",
        "trecho; texto; [início]",
        "Posição do trecho, sem diferenciar maiúsculas de minúsculas",
        'LOCALIZAR("p";B2)',
      ],
      ["REPT", "texto; vezes", "Repete o texto", 'REPT("*";5)'],
      [
        "TEXT",
        "valor; formato",
        "Transforma número ou data em texto formatado",
        'TEXTO(1234,5;"0,00")',
      ],
      ["VALUE", "texto", "Transforma texto em número", 'VALOR("12")'],
      [
        "EXACT",
        "texto 1; texto 2",
        "Compara dois textos, inclusive maiúsculas",
        'EXATO("Ana";"ANA")',
      ],
      ["CHAR", "código", "Caractere do código informado", "CARACT(65)"],
      ["CODE", "texto", "Código do primeiro caractere", 'CÓDIGO("A")'],
      [
        "TEXTBEFORE",
        "texto; separador; [ocorrência]",
        "O que vem antes do separador. Ocorrência negativa conta do fim",
        'TEXTOANTES("Gabriel - TI";" - ")',
      ],
      [
        "TEXTAFTER",
        "texto; separador; [ocorrência]",
        "O que vem depois do separador. Ocorrência negativa conta do fim",
        'TEXTODEPOIS("Gabriel - TI";" - ")',
      ],
      [
        "CLEAN",
        "texto",
        "Tira os caracteres invisíveis que vêm de outros sistemas",
        "TIRAR(B1)",
      ],
      [
        "UNICODE",
        "texto",
        "Código Unicode do primeiro caractere",
        'UNICODE("€")',
      ],
      [
        "UNICHAR",
        "código",
        "Caractere do código Unicode",
        "CARACTUNICODE(8364)",
      ],
    ],
  ],
  [
    "Data e hora",
    [
      ["TODAY", "", "Data de hoje", "HOJE()"],
      ["NOW", "", "Data e hora de agora", "AGORA()"],
      ["DATE", "ano; mês; dia", "Monta uma data", "DATA(2026;12;24)"],
      ["DAY", "data", "Dia do mês", "DIA(HOJE())"],
      ["MONTH", "data", "Número do mês", "MÊS(HOJE())"],
      ["YEAR", "data", "Ano", "ANO(HOJE())"],
      [
        "WEEKDAY",
        "data; [tipo]",
        "Dia da semana em número. Sem tipo, domingo é 1; com 2, segunda é 1",
        "DIA.DA.SEMANA(HOJE();2)",
      ],
      ["HOUR", "hora", "Hora", "HORA(AGORA())"],
      ["MINUTE", "hora", "Minuto", "MINUTO(AGORA())"],
      ["SECOND", "hora", "Segundo", "SEGUNDO(AGORA())"],
      [
        "EDATE",
        "data; meses",
        "Mesma data, meses depois ou antes",
        "DATAM(HOJE();3)",
      ],
      [
        "EOMONTH",
        "data; meses",
        "Último dia do mês, meses depois ou antes",
        "FIMMÊS(HOJE();0)",
      ],
      [
        "DAYS",
        "data final; data inicial",
        "Dias entre duas datas",
        "DIAS(DATA(2026;12;31);DATA(2026;12;24))",
      ],
      [
        "DATEDIF",
        "data inicial; data final; unidade",
        'Tempo entre datas em dias ("D"), meses ("M"), anos ("Y") ou meses além dos anos ("YM")',
        'DATADIF(DATA(2020;1;15);DATA(2026;12;24);"Y")',
      ],
      [
        "NETWORKDAYS",
        "data inicial; data final; [feriados]",
        "Dias de segunda a sexta entre as datas, sem os feriados informados",
        "DIATRABALHOTOTAL(DATA(2026;12;1);DATA(2026;12;31))",
      ],
      [
        "NETWORKDAYS.INTL",
        "data inicial; data final; [fim de semana]; [feriados]",
        "Dias úteis com fim de semana à escolha: 1 é sábado e domingo; 11, só domingo",
        "DIATRABALHOTOTAL.INTL(DATA(2026;12;1);DATA(2026;12;31);11)",
      ],
      [
        "WORKDAY",
        "data; dias úteis; [feriados]",
        "Data depois (ou antes) de tantos dias úteis",
        "DIATRABALHO(DATA(2026;12;24);10)",
      ],
      [
        "WORKDAY.INTL",
        "data; dias úteis; [fim de semana]; [feriados]",
        "Como DIATRABALHO, com fim de semana à escolha",
        "DIATRABALHO.INTL(DATA(2026;12;24);10;11)",
      ],
      [
        "WEEKNUM",
        "data; [tipo]",
        "Número da semana no ano. Com 2, a semana começa na segunda",
        "NÚMSEMANA(HOJE();2)",
      ],
      [
        "ISOWEEKNUM",
        "data",
        "Número da semana no padrão ISO",
        "NÚMSEMANAISO(HOJE())",
      ],
      ["TIME", "hora; minuto; segundo", "Monta um horário", "TEMPO(14;30;0)"],
    ],
  ],
  [
    "Avançadas",
    [
      [
        "LET",
        "nome 1; valor 1; …; conta",
        "Dá nome a partes da conta para reaproveitar",
        "LET(x;A1*2;x+10)",
      ],
      [
        "LAMBDA",
        "nome 1; …; conta",
        "Cria uma função própria",
        "LAMBDA(x;x*2)(5)",
      ],
      [
        "MAP",
        "intervalo; função",
        "Aplica uma função a cada célula",
        "MAP(A1:A4;LAMBDA(x;x*2))",
      ],
      [
        "REDUCE",
        "valor inicial; intervalo; função",
        "Junta todos os valores em um só",
        "REDUCE(0;A1:A4;LAMBDA(total;x;total+x))",
      ],
      [
        "SCAN",
        "valor inicial; intervalo; função",
        "Como REDUCE, mostrando cada etapa (saldo acumulado)",
        "SCAN(0;A1:A4;LAMBDA(total;x;total+x))",
      ],
      [
        "BYROW",
        "tabela; função",
        "Uma conta para cada linha",
        "BYROW(A1:C4;LAMBDA(linha;SOMA(linha)))",
      ],
      [
        "BYCOL",
        "tabela; função",
        "Uma conta para cada coluna",
        "BYCOL(A1:C4;LAMBDA(coluna;MÁXIMO(coluna)))",
      ],
      [
        "ISOMITTED",
        "nome",
        "Dentro de LAMBDA: o argumento foi deixado de fora?",
        "LAMBDA(x;y;SE(ISOMITTED(y);x;x+y))(5)",
      ],
    ],
  ],
  [
    "Verificação",
    [
      ["ISBLANK", "célula", "A célula está vazia?", "ÉCÉL.VAZIA(A1)"],
      ["ISNUMBER", "valor", "É número?", "ÉNÚM(A1)"],
      ["ISTEXT", "valor", "É texto?", "ÉTEXTO(B1)"],
      ["ISERROR", "valor", "Deu erro?", "ÉERROS(A1/0)"],
      ["ISNA", "valor", "Deu o erro #N/D?", "É.NÃO.DISP(NÃO.DISP())"],
      ["NA", "", "Escreve o erro #N/D de propósito", "NÃO.DISP()"],
      ["ISLOGICAL", "valor", "É verdadeiro ou falso?", "ÉLÓGICO(A1>5)"],
      ["ISNONTEXT", "valor", "Não é texto?", "É.NÃO.TEXTO(A1)"],
      ["ISREF", "valor", "É uma referência a células?", "ÉREF(A1)"],
      [
        "TYPE",
        "valor",
        "Tipo do valor: 1 número, 2 texto, 4 lógico, 16 erro, 64 várias células",
        "TIPO(A1)",
      ],
      [
        "N",
        "valor",
        "Converte em número: verdadeiro vira 1 e texto vira 0",
        "N(A1>5)",
      ],
      [
        "CELL",
        "informação; célula",
        'Dado da célula: "endereço", "lin", "col", "conteúdo" ou "tipo"',
        'CÉL("endereço";A1)',
      ],
      [
        "FORMULATEXT",
        "célula",
        "Mostra a fórmula de uma célula como texto",
        "FÓRMULATEXTO(E1)",
      ],
    ],
  ],
];

export const FUNCTION_GROUPS = GROUPS.map(([title, rows, note]) => ({
  title,
  note,
  items: rows.map(([id, args, text, example]) => ({
    id,
    name: localName(id),
    args,
    text,
    example: `=${example}`,
    // CLEAN também atende por LIMPAR; FIND, por ENCONTRAR…
    others: otherNames(id).join(" "),
    // Aceita o intervalo selecionado como único argumento (=SOMA(A1:A9))
    range: args === "valores" || args === "intervalo",
  })),
}));
export const FUNCTION_TOTAL = FUNCTION_NAMES.length;

const plain = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Busca sem acento, por nome em português ou inglês e pelo que a fórmula faz. */
export function searchFunctions(query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return FUNCTION_GROUPS;
  return FUNCTION_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((f) => {
      const text = plain(
        `${f.name} ${f.id} ${f.others} ${f.text} ${group.title}`
      );
      return words.every((w) => text.includes(w));
    }),
  })).filter((group) => group.items.length);
}
