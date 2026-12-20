export function formatAge(age: number) {
  return "Age " + age + (age === 1 ? " year" : " years");
}

export function patientBirthDetails(patient: { dob: string; age: number }) {
  return "DOB " + patient.dob + " · " + formatAge(patient.age);
}

export async function exportLabel(record: any, action: string) {
  const qr = new Image();
  qr.src = "/api/v1/codes/" + record.code + "/png";
  await qr.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1300;
  const text = [
    record.ref,
    record.name,
    record.status ? formatAge(record.age) : patientBirthDetails(record),
    "MRN " + record.mrn,
    ...(record.status
      ? [
          record.accession + " • " + record.kind,
          record.test,
          record.collected + " • " + record.collector,
        ]
      : []),
  ];
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 32px sans-serif";
  const lines: string[] = [];
  for (const value of text) {
    let row = "";
    for (const char of value) {
      if (ctx.measureText(row + char).width > 660) {
        lines.push(row);
        row = "";
      }
      row += char;
    }
    lines.push(row);
  }
  canvas.height = Math.max(620, 170 + lines.length * 49);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(qr, 12, 20);
  ctx.fillStyle = "#0d756d";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("SpecimenSafe   /   DEMO ONLY", 610, 70);
  ctx.fillStyle = "#111";
  ctx.font = "bold 32px sans-serif";
  lines.forEach((line, i) => ctx.fillText(line, 610, 145 + i * 49));
  const url = canvas.toDataURL();
  if (action === "Download") {
    const a = document.createElement("a");
    a.href = url;
    a.download = record.ref + ".png";
    a.click();
  } else {
    const img = new Image();
    img.className = "printOnly";
    img.src = url;
    await img.decode();
    document.body.appendChild(img);
    try {
      window.print();
    } finally {
      img.remove();
    }
  }
}
