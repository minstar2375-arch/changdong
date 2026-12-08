#!/bin/bash
# 더블클릭하면 체험판 서버를 켜고 브라우저를 엽니다. 끝낼 때는 이 창을 닫으세요.
cd "$(dirname "$0")"
( sleep 1; open "http://localhost:5173" ) &
python3 tools/serve.py 5173
