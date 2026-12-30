; Programas individuais do gEdition: atalhos, "Abrir com" e Aplicativos padrão do Windows.
; SHELL_CONTEXT segue a escolha do instalador: só este usuário ou todos do computador.
; As extensões repetem as de electron/launch.cjs.

; Avisa o Windows para atualizar ícones e associações (SHCNE_ASSOCCHANGED)
!macro geRefresh
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro geProgram NAME DESCRIPTION
  CreateShortCut "$SMPROGRAMS\gEdition ${NAME}.lnk" "$INSTDIR\gEdition ${NAME}.exe" "" "$INSTDIR\gEdition ${NAME}.exe" 0 "" "" "${DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "$SMPROGRAMS\gEdition ${NAME}.lnk" "com.gedition.${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\gEdition\${NAME}\Capabilities" "ApplicationName" "gEdition ${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\gEdition\${NAME}\Capabilities" "ApplicationDescription" "${DESCRIPTION}"
  WriteRegStr SHELL_CONTEXT "Software\gEdition\${NAME}\Capabilities" "ApplicationIcon" "$INSTDIR\gEdition ${NAME}.exe,0"
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "gEdition ${NAME}" "Software\gEdition\${NAME}\Capabilities"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\gEdition ${NAME}.exe" "FriendlyAppName" "gEdition ${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\gEdition ${NAME}.exe\shell\open\command" "" '"$INSTDIR\gEdition ${NAME}.exe" "%1"'
!macroend

!macro geUnProgram NAME
  Delete "$SMPROGRAMS\gEdition ${NAME}.lnk"
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "gEdition ${NAME}"
  DeleteRegKey SHELL_CONTEXT "Software\gEdition\${NAME}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Applications\gEdition ${NAME}.exe"
!macroend

; Tipo de arquivo de um programa
!macro geClass NAME CLASS DESCRIPTION
  WriteRegStr SHELL_CONTEXT "Software\Classes\gEdition.${CLASS}" "" "${DESCRIPTION}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\gEdition.${CLASS}\DefaultIcon" "" "$INSTDIR\gEdition ${NAME}.exe,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\gEdition.${CLASS}\shell\open" "FriendlyAppName" "gEdition ${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\gEdition.${CLASS}\shell\open\command" "" '"$INSTDIR\gEdition ${NAME}.exe" "%1"'
!macroend

; Aparece em "Abrir com" e em Aplicativos padrão
!macro geOpenWith NAME CLASS EXT
  WriteRegNone SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "gEdition.${CLASS}"
  WriteRegStr SHELL_CONTEXT "Software\gEdition\${NAME}\Capabilities\FileAssociations" ".${EXT}" "gEdition.${CLASS}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\gEdition ${NAME}.exe\SupportedTypes" ".${EXT}" ""
!macroend

; O mesmo, e passa a abrir com duplo clique. Quem era o programa antes fica anotado, para a
; desinstalação devolver. Se a pessoa já escolheu um programa no Windows, a escolha dela vale mais.
!macro geDefault NAME CLASS EXT
  !insertmacro geOpenWith "${NAME}" "${CLASS}" "${EXT}"
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${If} $R0 != "gEdition.${CLASS}"
    ${If} $R0 == "gEdition Document"
    ${OrIf} $R0 == "gEdition Spreadsheet"
    ${OrIf} $R0 == "gEdition Presentation"
    ${OrIf} $R0 == "gEdition Drawing"
      StrCpy $R0 ""
    ${EndIf}
    WriteRegStr SHELL_CONTEXT "Software\gEdition\Backup" ".${EXT}" "$R0"
    WriteRegStr SHELL_CONTEXT "Software\Classes\.${EXT}" "" "gEdition.${CLASS}"
  ${EndIf}
!macroend

!macro geForget CLASS EXT
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "gEdition.${CLASS}"
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${If} $R0 == "gEdition.${CLASS}"
    ReadRegStr $R1 SHELL_CONTEXT "Software\gEdition\Backup" ".${EXT}"
    ${If} $R1 == ""
      DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" ""
    ${Else}
      WriteRegStr SHELL_CONTEXT "Software\Classes\.${EXT}" "" "$R1"
    ${EndIf}
  ${EndIf}
  DeleteRegValue SHELL_CONTEXT "Software\gEdition\Backup" ".${EXT}"
!macroend

; A versão 2.2 ligava os arquivos a um tipo só e deixava a ligação para trás ao sair
!macro geDropOld CLASS EXT
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "${CLASS}"
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${If} $R0 == "${CLASS}"
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${EndIf}
!macroend

!macro customInstall
  Push $R0
  !insertmacro geDropOld "gEdition Document" "txt"
  !insertmacro geDropOld "gEdition Document" "html"
  !insertmacro geDropOld "gEdition Document" "htm"
  !insertmacro geDropOld "gEdition Document" "md"

  !insertmacro geProgram "Docs" "Documentos de texto"
  !insertmacro geClass "Docs" "Document" "Documento do gEdition Docs"
  !insertmacro geDefault "Docs" "Document" "docx"
  !insertmacro geDefault "Docs" "Document" "mdoc"
  !insertmacro geOpenWith "Docs" "Document" "txt"
  !insertmacro geOpenWith "Docs" "Document" "html"
  !insertmacro geOpenWith "Docs" "Document" "htm"
  !insertmacro geOpenWith "Docs" "Document" "md"

  !insertmacro geProgram "Sheets" "Planilhas"
  !insertmacro geClass "Sheets" "Spreadsheet" "Planilha do gEdition Sheets"
  !insertmacro geDefault "Sheets" "Spreadsheet" "xlsx"
  !insertmacro geDefault "Sheets" "Spreadsheet" "xlsm"
  !insertmacro geDefault "Sheets" "Spreadsheet" "xls"
  !insertmacro geDefault "Sheets" "Spreadsheet" "ods"
  !insertmacro geDefault "Sheets" "Spreadsheet" "csv"
  !insertmacro geDefault "Sheets" "Spreadsheet" "tsv"
  !insertmacro geDefault "Sheets" "Spreadsheet" "msheet"

  !insertmacro geProgram "Slides" "Apresentações"
  !insertmacro geClass "Slides" "Presentation" "Apresentação do gEdition Slides"
  !insertmacro geDefault "Slides" "Presentation" "pptx"
  !insertmacro geDefault "Slides" "Presentation" "odp"
  !insertmacro geDefault "Slides" "Presentation" "mslide"

  !insertmacro geProgram "Draw" "Desenhos e diagramas"
  !insertmacro geClass "Draw" "Drawing" "Desenho do gEdition Draw"
  !insertmacro geDefault "Draw" "Drawing" "excalidraw"

  !insertmacro geProgram "Quadro" "Quadros brancos"
  !insertmacro geClass "Quadro" "Board" "Quadro do gQuadro"
  !insertmacro geDefault "Quadro" "Board" "gquadro"

  Pop $R0
  !insertmacro geRefresh
!macroend

!macro customUnInstall
  Push $R0
  Push $R1
  !insertmacro geForget "Document" "docx"
  !insertmacro geForget "Document" "mdoc"
  !insertmacro geForget "Document" "txt"
  !insertmacro geForget "Document" "html"
  !insertmacro geForget "Document" "htm"
  !insertmacro geForget "Document" "md"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\gEdition.Document"
  !insertmacro geUnProgram "Docs"
  !insertmacro geForget "Spreadsheet" "xlsx"
  !insertmacro geForget "Spreadsheet" "xlsm"
  !insertmacro geForget "Spreadsheet" "xls"
  !insertmacro geForget "Spreadsheet" "ods"
  !insertmacro geForget "Spreadsheet" "csv"
  !insertmacro geForget "Spreadsheet" "tsv"
  !insertmacro geForget "Spreadsheet" "msheet"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\gEdition.Spreadsheet"
  !insertmacro geUnProgram "Sheets"
  !insertmacro geForget "Presentation" "pptx"
  !insertmacro geForget "Presentation" "odp"
  !insertmacro geForget "Presentation" "mslide"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\gEdition.Presentation"
  !insertmacro geUnProgram "Slides"
  !insertmacro geForget "Drawing" "excalidraw"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\gEdition.Drawing"
  !insertmacro geUnProgram "Draw"
  !insertmacro geForget "Board" "gquadro"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\gEdition.Board"
  !insertmacro geUnProgram "Quadro"
  DeleteRegKey SHELL_CONTEXT "Software\gEdition\Backup"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\gEdition"
  Pop $R1
  Pop $R0
  !insertmacro geRefresh
!macroend
