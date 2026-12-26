"""빈 엑셀 양식(assets/wordcard-template.xlsx)을 만든다. 열 이름은 js/importer.js의 TEMPLATE_COLUMNS와 같아야 한다.
   실행: python3 tools/build-template.py   (openpyxl 필요)"""
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

COLUMNS = [('Day', 9), ('중요도', 8.5), ('단어', 17), ('품사 및 뜻', 28),
           ('유의어 (=)', 24), ('반의어 (↔)', 16), ('영어 예문', 50), ('한글 해석', 44), ('파생어·참고어', 34), ('어원', 32)]
EXAMPLES = [
    ['Day 01', '★★★', 'decline', 'ⓥ 1 줄어들다, 감소하다\n2 (정중히) 거절하다',
     '[1] decrease, diminish\n[2] refuse, turn down', '[1] increase (증가하다)\n[2] accept (받아들이다)',
     '[1] The number of visitors declined last winter.\n[2] She politely declined our invitation.',
     '[1] 지난겨울에 방문객 수가 줄었다.\n[2] 그녀는 우리의 초대를 정중히 거절했다.',
     '+ declining ⓐ 기우는, 쇠퇴하는', '√ de <down> cline <bend> 아래로 기울다'],
    ['Day 01', '★☆☆', 'fragile', 'ⓐ 깨지기 쉬운, 연약한', 'delicate, breakable', 'sturdy (튼튼한)',
     'Please carry the fragile box with both hands.', '깨지기 쉬운 상자는 두 손으로 옮겨 주세요.', '+ fragility ⓝ 깨지기 쉬움', None],
]
GUIDE = [
    ('기본', '단어 하나를 한 줄에 씁니다. 첫 번째 시트의 첫 줄(열 이름)은 지우지 마세요.'),
    ('꼭 필요한 열', '단어, 품사 및 뜻. 나머지는 비워 두어도 됩니다.'),
    ('뜻이 여러 개', '한 칸 안에서 줄을 바꾸고(Alt+Enter) 1, 2, 3 번호를 붙입니다.'),
    ('유의어·반의어·예문', '어느 뜻의 것인지 앞에 [1], [2]처럼 번호를 붙입니다. 뜻이 하나면 번호가 필요 없습니다.'),
    ('반의어의 뜻', '단어 뒤 괄호에 씁니다. 예: increase (증가하다)'),
    ('예문과 해석', '예문과 해석의 줄 수와 순서를 똑같이 맞춥니다.'),
    ('작성 예시', "'작성 예시' 시트는 참고용이며 사이트에 올려도 단어장에 들어가지 않습니다."),
]
line = Side(style='thin', color='CBD5E1')
wrap = Alignment(vertical='center', wrap_text=True)


def sheet(ws, rows, blank=0):
    ws.append([name for name, _ in COLUMNS])
    for row in rows:
        ws.append(row)
    for i, (_, width) in enumerate(COLUMNS, 1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = width
        for r in range(1, len(rows) + blank + 2):
            c = ws.cell(r, i)
            if r == 1:
                c.font = Font(name='맑은 고딕', size=10, bold=True, color='FFFFFF')
                c.fill = PatternFill('solid', fgColor='334155')
                c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
            else:
                c.font = Font(name='맑은 고딕', size=10, bold=i == 3)
                c.alignment = wrap
                c.number_format = '@'      # 엑셀이 글자를 날짜나 수로 바꾸지 않게 한다
            c.border = Border(bottom=line)
    ws.row_dimensions[1].height = 26
    ws.freeze_panes = 'A2'
    ws.page_setup.orientation = 'landscape'
    ws.page_setup.paperSize = 9


wb = Workbook()
wb.active.title = '단어장'
sheet(wb.active, [], blank=100)
sheet(wb.create_sheet('작성 예시'), EXAMPLES)
guide = wb.create_sheet('작성 방법')
for row in GUIDE:
    guide.append(row)
guide.column_dimensions['A'].width = 22
guide.column_dimensions['B'].width = 90
for row in guide.iter_rows():
    row[0].font = Font(name='맑은 고딕', size=10, bold=True)
    row[1].font = Font(name='맑은 고딕', size=10)
wb.save('assets/wordcard-template.xlsx')
