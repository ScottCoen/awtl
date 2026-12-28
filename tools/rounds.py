"""Read a flat Access scores table or CSV export. Write a new UTF-8 league CSV."""
import argparse
import csv
from datetime import datetime
import io
from pathlib import Path
import subprocess

def convert():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--table",help="Access table name (requires mdbtools)")
    for column in ("name","date","gross","course","team"):
        parser.add_argument("--"+column,default=column)
    parser.add_argument("--format",default="%Y-%m-%d",help="CSV date pattern")
    args=parser.parse_args()
    if args.source.suffix.lower() in (".mdb",".accdb"):
        if not args.table:
            parser.error("Choose a table with --table. List tables using mdb-tables -1 FILE.")
        raw=subprocess.check_output(["mdb-export","-D","%Y-%m-%d","-T","%Y-%m-%d",str(args.source.resolve()),args.table])
    else:
        raw=args.source.read_bytes()
    reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig"),newline=""))
    fields=["name","date","gross","course","team"]
    for key in fields[:3]:
        if getattr(args,key) not in (reader.fieldnames or []):
            parser.error("Missing column for "+key)
    rows=[]
    for row in reader:
        values=[(row.get(getattr(args,k)) or "").strip() for k in fields]
        if values[2] in ("","99"):
            continue
        values[1]=datetime.strptime(values[1],args.format).date().isoformat()
        if not values[0] or not 9<=int(values[2])<=90:
            parser.error(f"Check name and gross on line {reader.line_num}")
        rows.append(values)
    with args.output.open("x",encoding="utf-8",newline="") as output:
        writer=csv.writer(output)
        writer.writerow(fields)
        writer.writerows(rows)
    print(f"Prepared {len(rows)} rounds for validation")

if __name__=="__main__":
    convert()
