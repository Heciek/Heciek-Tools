; Odinstalowanie sprząta menu pod prawym przyciskiem. Przy aktualizacji zostaje, bo nowa wersja i tak je odświeży.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    ExecWait '"$INSTDIR\heciek-tools.exe" --sprzataj'
  ${EndIf}
!macroend
