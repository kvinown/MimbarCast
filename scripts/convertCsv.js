const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");

const inputFilePath = path.join(__dirname, "../data/tb.csv");
const outputFilePath = path.join(__dirname, "../data/alkitab-tb.json");

// Senarai Kitab untuk Perjanjian Lama dan Perjanjian Baru
const daftarPL = [
	"Kej",
	"Kel",
	"Ima",
	"Bil",
	"Ula",
	"Yos",
	"Hak",
	"Rut",
	"1 Sam",
	"2 Sam",
	"1 Raj",
	"2 Raj",
	"1 Taw",
	"2 Taw",
	"Ezr",
	"Neh",
	"Est",
	"Ayb",
	"Maz",
	"Ams",
	"Pkh",
	"Kid",
	"Yes",
	"Yer",
	"Rat",
	"Yeh",
	"Dan",
	"Hos",
	"Yoe",
	"Amo",
	"Oba",
	"Yun",
	"Mik",
	"Nah",
	"Hab",
	"Zef",
	"Hag",
	"Zak",
	"Mal",
];

const daftarPB = ["Mat", "Mar", "Luk", "Yoh", "Kis", "Rom", "1 Kor", "2 Kor", "Gal", "Efe", "Flp", "Kol", "1 Tes", "2 Tes", "1 Tim", "2 Tim", "Tit", "Flm", "Ibr", "Yak", "1 Pet", "2 Pet", "1 Yoh", "2 Yoh", "3 Yoh", "Yud", "Why"];

const namaKitabMap = {
	Kej: "Kejadian",
	Kel: "Keluaran",
	Ima: "Imamat",
	Bil: "Bilangan",
	Ula: "Ulangan",
	Yos: "Yosua",
	Hak: "Hakim-hakim",
	Rut: "Rut",
	"1 Sam": "1 Samuel",
	"2 Sam": "2 Samuel",
	"1 Raj": "1 Raja-raja",
	"2 Raj": "2 Raja-raja",
	"1 Taw": "1 Tawarikh",
	"2 Taw": "2 Tawarikh",
	Ezr: "Ezra",
	Neh: "Nehemia",
	Est: "Ester",
	Ayb: "Ayub",
	Maz: "Mazmur",
	Ams: "Amsal",
	Pkh: "Pengkhotbah",
	Kid: "Kidung Agung",
	Yes: "Yesaya",
	Yer: "Yeremia",
	Rat: "Ratapan",
	Yeh: "Yehezkiel",
	Dan: "Daniel",
	Hos: "Hosea",
	Yoe: "Yoel",
	Amo: "Amos",
	Oba: "Obaja",
	Yun: "Yunus",
	Mik: "Mikha",
	Nah: "Nahum",
	Hab: "Habakuk",
	Zef: "Zefanya",
	Hag: "Hagai",
	Zak: "Zakharia",
	Mal: "Maleakhi",
	Mat: "Matius",
	Mar: "Markus",
	Luk: "Lukas",
	Yoh: "Yohanes",
	Kis: "Kisah Para Rasul",
	Rom: "Roma",
	"1 Kor": "1 Korintus",
	"2 Kor": "2 Korintus",
	Gal: "Galatia",
	Efe: "Efesus",
	Flp: "Filipi",
	Kol: "Kolose",
	"1 Tes": "1 Tesalonika",
	"2 Tes": "2 Tesalonika",
	"1 Tim": "1 Timotius",
	"2 Tim": "2 Timotius",
	Tit: "Titus",
	Flm: "Filemon",
	Ibr: "Ibrani",
	Yak: "Yakobus",
	"1 Pet": "1 Petrus",
	"2 Pet": "2 Petrus",
	"1 Yoh": "1 Yohanes",
	"2 Yoh": "2 Yohanes",
	"3 Yoh": "3 Yohanes",
	Yud: "Yudas",
	Why: "Wahyu",
};

const tempDb = {};

console.log("⏳ Sedang membaca dan menyusun data tb.csv...");

fs.createReadStream(inputFilePath)
	.pipe(csv())
	.on("data", (row) => {
		const { kitab, pasal, ayat, firman } = row;

		if (!tempDb[kitab]) tempDb[kitab] = {};
		if (!tempDb[kitab][pasal]) tempDb[kitab][pasal] = [];

		tempDb[kitab][pasal].push({
			nomor: parseInt(ayat),
			firman: firman.trim(),
		});
	})
	.on("end", () => {
		console.log("✅ Selesai membaca CSV. Sedang merapikan format JSON...");

		const finalData = {
			versi: "Terjemahan Baru (TB)",
			perjanjian_lama: [],
			perjanjian_baru: [],
		};

		for (const [singkatan, pasalObj] of Object.entries(tempDb)) {
			const kitabData = {
				nama: namaKitabMap[singkatan] || singkatan,
				singkatan: singkatan,
				pasal: [],
			};

			for (const [noPasal, arrayAyat] of Object.entries(pasalObj)) {
				kitabData.pasal.push({
					nomor: parseInt(noPasal),
					ayat: arrayAyat,
				});
			}

			// Pisahkan ke dalam array yang bersesuaian
			if (daftarPL.includes(singkatan)) {
				finalData.perjanjian_lama.push(kitabData);
			} else if (daftarPB.includes(singkatan)) {
				finalData.perjanjian_baru.push(kitabData);
			}
		}

		fs.writeFileSync(outputFilePath, JSON.stringify(finalData, null, 2), "utf-8");

		console.log("🎉 Berjaya! Fail alkitab-tb.json telah dibuat dengan pembahagian PL dan PB.");
	})
	.on("error", (err) => {
		console.error("❌ Terdapat ralat semasa membaca CSV:", err);
	});
