// Read the conditioned half-foot DEM. Bucketed priority flood finds the lowest
// tide admitting each cell along a shared-side route from a mapped marine seed.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <vector>
#include <string>
#include <cpl_string.h>
#include <gdal_priv.h>

int main(int argc, char** argv) {
    if (argc != 4 && argc != 5) throw std::runtime_error("usage: marine_half_foot terrain.tif five_foot_seeds.u8 web_sills.u8 [native_sills.tif]");
    GDALAllRegister();
    auto* ds = static_cast<GDALDataset*>(GDALOpen(argv[1], GA_ReadOnly));
    if (!ds) throw std::runtime_error("Unreadable DEM");
    const int w = ds->GetRasterXSize(), h = ds->GetRasterYSize(), nw = w / 10;
    double gt[6];
    if (w != 21860 || h != 28240 || ds->GetGeoTransform(gt) != CE_None ||
        std::abs(gt[0] - 401465) > 1e-4 || std::abs(gt[3] - 70425) > 1e-4 ||
        std::abs(gt[1] - .5) > 1e-8 || std::abs(gt[5] + .5) > 1e-8) throw std::runtime_error("Unexpected grid");
    const std::string projection = ds->GetProjectionRef();
    auto* band = ds->GetRasterBand(1);
    const float nodata = static_cast<float>(band->GetNoDataValue());
    std::vector<uint8_t> terrain(size_t(w) * h, 255);
    std::vector<uint8_t> seeds(size_t(nw) * (h / 10));
    std::vector<uint8_t> reports(seeds.size(), 255);
    std::ifstream in(argv[2], std::ios::binary);
    if (!in.read(reinterpret_cast<char*>(seeds.data()), seeds.size()) ||
        in.peek() != std::ifstream::traits_type::eof()) {
        throw std::runtime_error("Wrong seed grid length");
    }

    constexpr int offset = 50, max_code = 250;
    std::vector<float> strip(size_t(w) * 64);
    std::array<std::vector<int>, max_code + 1> buckets;
    std::vector<uint8_t> native_levels;
    if (argc == 5) native_levels.assign(terrain.size(), 255);
    size_t seed_count = 0, valid_count = 0, visited = 0;

    for (int top = 0; top < h; top += 64) {
        int lines = std::min(64, h - top);
        if (band->RasterIO(GF_Read, 0, top, w, lines, strip.data(), w, lines,
                           GDT_Float32, 0, 0, nullptr) != CE_None) {
            throw std::runtime_error("Cannot read terrain");
        }
        for (int row = 0; row < lines; ++row) {
            const int y = top + row;
            for (int x = 0; x < w; ++x) {
                const float ground = strip[row * w + x];
                if (!std::isfinite(ground) || ground == nodata) continue;
                ++valid_count;
                const long code = std::lround(10.0 * ground) + offset;
                if (code > max_code) continue;
                if (code < 0) throw std::runtime_error("Elevation below encoding range");

                const int cell = y * w + x;
                if (x % 10 == 5 && y % 10 == 5 && seeds[(y / 10) * nw + x / 10]) {
                    if (ground > 2.00001) throw std::runtime_error("Seed exceeds source qualification");
                    buckets[code].push_back(cell);
                    ++seed_count;
                } else {
                    terrain[cell] = static_cast<uint8_t>(code);
                }
            }
        }
    }
    GDALClose(ds);
    if (!seed_count) throw std::runtime_error("No marine seeds");

    for (int level = 0; level <= max_code; ++level) {
        auto visit = [&](int neighbour) {
            int ground = terrain[neighbour];
            if (ground == 255) return;
            // Every later path must still cross this ground from a frontier at
            // least as high. We can mark the cell on its first discovery.
            terrain[neighbour] = 255;
            buckets[std::max(ground, level)].push_back(neighbour);
        };
        while (!buckets[level].empty()) {
            const int cell = buckets[level].back();
            buckets[level].pop_back();
            ++visited;
            const int y = cell / w, x = cell % w;
            if (!native_levels.empty()) native_levels[cell] = static_cast<uint8_t>(level);
            if (x % 10 == 5 && y % 10 == 5) {
                reports[(y / 10) * nw + x / 10] = static_cast<uint8_t>(level);
            }
            if (x > 0) visit(cell - 1);
            if (x + 1 < w) visit(cell + 1);
            if (y > 0) visit(cell - w);
            if (y + 1 < h) visit(cell + w);
        }
    }
    if (!native_levels.empty()) {
        CPLStringList options;
        options.SetNameValue("TILED", "YES");
        options.SetNameValue("COMPRESS", "DEFLATE");
        options.SetNameValue("PREDICTOR", "2");
        auto* driver = GetGDALDriverManager()->GetDriverByName("GTiff");
        auto* fine = driver->Create(argv[4], w, h, 1, GDT_Byte, options.List());
        if (!fine) throw std::runtime_error("Cannot create native grid");
        fine->SetGeoTransform(gt);
        fine->SetProjection(projection.c_str());
        auto* sill = fine->GetRasterBand(1);
        sill->SetDescription("Lowest tide admitting the cell, ft NAVD88");
        sill->SetUnitType("ft");
        sill->SetScale(.1);
        sill->SetOffset(-5);
        sill->SetNoDataValue(255);
        fine->SetMetadataItem("STAGE_RANGE", "Through 20 ft NAVD88. NoData indicates no modeled entry through that stage or outside terrain.");
        if (sill->RasterIO(GF_Write, 0, 0, w, h, native_levels.data(), w, h, GDT_Byte, 0, 0, nullptr) != CE_None)
            throw std::runtime_error("Cannot write native connection grid");
        GDALClose(fine);
    }
    std::ofstream out(argv[3], std::ios::binary);
    if (!out.write(reinterpret_cast<char*>(reports.data()), reports.size())) throw std::runtime_error("Cannot write output");
    std::cout << "valid " << valid_count << " seeded " << seed_count << " visited " << visited << "\n";
}
