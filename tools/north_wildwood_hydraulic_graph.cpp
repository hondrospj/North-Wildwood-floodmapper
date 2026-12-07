// Build the North Wildwood hydraulic terrain graph at one-foot or half-foot spacing.
//
// The terrain is quantized only for graph topology (0.1 ft NAVD88).  Source
// blocks follow the literal four-neighbour rule: every <=2.0 ft component must
// cover at least 101 square feet. No hand-
// drawn polygon is allowed to add or remove source cells.
// The 21-cell bulkhead is already stitched into the supplied bare-earth DEM at
// 7.5 ft NAVD88 by GDAL. This builder verifies, but never silently changes,
// that terrain. NSI 2026 first-floor elevations remain structure-impact
// thresholds rather than hydraulic walls. Storm-drain exchange is disabled.

#include "gdal_priv.h"
#include "cpl_conv.h"
#include "ogr_spatialref.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;

constexpr int16_t NODATA_ELEV = std::numeric_limits<int16_t>::min();
constexpr int16_t NO_CONNECTION = std::numeric_limits<int16_t>::max();
constexpr int32_t INACTIVE = std::numeric_limits<int32_t>::min();
constexpr int16_t BULKHEAD_STAGE10 = 75;
constexpr int16_t MODEL_MAX10 = 200;
constexpr int16_t HIST_MIN10 = -100;
constexpr int16_t HIST_MAX10 = 200;
constexpr int HIST_BINS = HIST_MAX10 - HIST_MIN10 + 1;
constexpr int32_t SOURCE_MIN_CELLS = 101;
constexpr int CONTROL_VOLUME_SIZE_FT = 25;
constexpr int CONNECTION_BIN10 = 20;

struct Inputs {
  fs::path dem;
  fs::path hard;
  fs::path developed;
  fs::path output;
  bool connectivity_only = false;
};

struct RasterInfo {
  int width = 0;
  int height = 0;
  std::array<double, 6> geotransform{};
  std::string projection;
  double cell_size_ft = 1.0;
};

struct Dsu {
  std::vector<int32_t> parent;
  std::vector<int32_t> head;
  std::vector<int32_t> tail;
  std::vector<int32_t> next;
  std::vector<uint8_t> connected;

  explicit Dsu(size_t count)
      : parent(count, INACTIVE),
        head(count, -1),
        tail(count, -1),
        next(count, -1),
        connected(count, 0) {}

  int32_t find(int32_t value) {
    int32_t root = value;
    while (parent[root] >= 0) root = parent[root];
    while (value != root) {
      int32_t following = parent[value];
      parent[value] = root;
      value = following;
    }
    return root;
  }
};

struct ZoneSummary {
  int16_t connection10 = NO_CONNECTION;
  uint64_t cell_count = 0;
  uint64_t source_cells = 0;
  uint64_t grate_cells = 0;
  uint64_t hard_cells = 0;
  uint64_t developed_cells = 0;
  std::array<uint64_t, HIST_BINS> histogram{};
};

Inputs parse_args(int argc, char** argv) {
  Inputs result;
  for (int index = 1; index < argc; ++index) {
    const std::string key = argv[index];
    if (key == "--connectivity-only") {
      result.connectivity_only = true;
      continue;
    }
    if (++index == argc) throw std::runtime_error("Missing value for " + key);
    const fs::path value = argv[index];
    if (key == "--dem") result.dem = value;
    else if (key == "--hard") result.hard = value;
    else if (key == "--developed") result.developed = value;
    else if (key == "--output") result.output = value;
    else throw std::runtime_error("Unknown argument: " + key);
  }
  if (result.dem.empty() || result.hard.empty() || result.developed.empty() ||
      result.output.empty()) {
    throw std::runtime_error(
        "Usage: north_wildwood_hydraulic_graph --dem DEM --hard MASK "
        "--developed MASK --output DIRECTORY");
  }
  return result;
}

GDALDataset* open_raster(const fs::path& path) {
  GDALDataset* dataset = static_cast<GDALDataset*>(
      GDALOpen(path.string().c_str(), GA_ReadOnly));
  if (!dataset) throw std::runtime_error("Could not open " + path.string());
  return dataset;
}

RasterInfo read_dem(
    const fs::path& path,
    std::vector<int16_t>& elevation10,
    std::vector<uint8_t>& source_eligible) {
  GDALDataset* dataset = open_raster(path);
  RasterInfo info;
  info.width = dataset->GetRasterXSize();
  info.height = dataset->GetRasterYSize();
  if (dataset->GetGeoTransform(info.geotransform.data()) != CE_None) {
    GDALClose(dataset);
    throw std::runtime_error("DEM has no geotransform");
  }
  info.projection = dataset->GetProjectionRef();
  info.cell_size_ft = info.geotransform[1];
  const auto* crs = dataset->GetSpatialRef();
  if ((info.cell_size_ft != 1.0 && info.cell_size_ft != 0.5) ||
      info.geotransform[2] != 0.0 || info.geotransform[4] != 0.0 ||
      info.geotransform[5] != -info.cell_size_ft || !crs || !crs->IsProjected() ||
      std::abs(crs->GetLinearUnits() - 1200.0 / 3937.0) > 1e-8) {
    GDALClose(dataset);
    throw std::runtime_error("Expected an aligned one-foot or half-foot DEM in US survey feet");
  }
  const size_t count = static_cast<size_t>(info.width) * info.height;
  if (count > std::numeric_limits<int32_t>::max()) {
    GDALClose(dataset);
    throw std::runtime_error("DEM exceeds the maximum graph cell count");
  }
  std::vector<float> source(static_cast<size_t>(info.width) * 128);
  GDALRasterBand* band = dataset->GetRasterBand(1);
  int has_nodata = 0;
  const double nodata = band->GetNoDataValue(&has_nodata);
  elevation10.resize(count, NODATA_ELEV);
  source_eligible.resize(count, 0);
  uint64_t valid_count = 0;
  for (int row = 0; row < info.height; row += 128) {
    const int rows = std::min(128, info.height - row);
    if (band->RasterIO(GF_Read, 0, row, info.width, rows, source.data(),
                       info.width, rows, GDT_Float32, 0, 0) != CE_None) {
      GDALClose(dataset);
      throw std::runtime_error("Could not read DEM");
    }
    const size_t offset = static_cast<size_t>(row) * info.width;
    const size_t length = static_cast<size_t>(rows) * info.width;
    for (size_t i = 0; i < length; ++i) {
      const float value = source[i];
      if (!std::isfinite(value) || (has_nodata && value == static_cast<float>(nodata))) continue;
      elevation10[offset + i] = static_cast<int16_t>(std::clamp(
          static_cast<int>(std::lround(value * 10.0)), -300, 300));
      source_eligible[offset + i] = value <= 2.0000001f ? 1 : 0;
      ++valid_count;
    }
  }
  GDALClose(dataset);
  std::cout << "Loaded " << valid_count << " valid " << info.cell_size_ft << "-ft DEM cells" << std::endl;
  return info;
}

std::vector<uint8_t> read_mask(
    const fs::path& path,
    const RasterInfo& info) {
  GDALDataset* dataset = open_raster(path);
  if (dataset->GetRasterXSize() != info.width ||
      dataset->GetRasterYSize() != info.height) {
    GDALClose(dataset);
    throw std::runtime_error("Mask dimensions do not match DEM: " + path.string());
  }
  double transform[6];
  bool aligned = dataset->GetGeoTransform(transform) == CE_None;
  for (int i = 0; aligned && i < 6; ++i) aligned = std::abs(transform[i] - info.geotransform[i]) < 1e-8;
  OGRSpatialReference mask_srs(dataset->GetProjectionRef());
  OGRSpatialReference dem_srs(info.projection.c_str());
  aligned = aligned && !info.projection.empty() && !mask_srs.IsEmpty() && mask_srs.IsSame(&dem_srs);
  if (!aligned) {
    GDALClose(dataset);
    throw std::runtime_error("Mask CRS/geotransform does not match DEM: " + path.string());
  }
  const size_t count = static_cast<size_t>(info.width) * info.height;
  std::vector<uint8_t> values(count);
  if (dataset->GetRasterBand(1)->RasterIO(
          GF_Read, 0, 0, info.width, info.height, values.data(),
          info.width, info.height, GDT_Byte, 0, 0) != CE_None) {
    GDALClose(dataset);
    throw std::runtime_error("Could not read mask " + path.string());
  }
  int has_nodata = 0;
  const double nodata = dataset->GetRasterBand(1)->GetNoDataValue(&has_nodata);
  GDALClose(dataset);
  for (uint8_t& value : values) value = (has_nodata && value == nodata) ? 0 : (value ? 1 : 0);
  return values;
}

template <typename T>
void write_raw(const fs::path& path, const std::vector<T>& values) {
  std::ofstream stream(path, std::ios::binary);
  if (!stream) throw std::runtime_error("Could not create " + path.string());
  stream.write(
      reinterpret_cast<const char*>(values.data()),
      static_cast<std::streamsize>(values.size() * sizeof(T)));
  if (!stream) throw std::runtime_error("Could not write " + path.string());
}

void write_geotiff(
    const fs::path& path,
    const void* values,
    const RasterInfo& info,
    GDALDataType type,
    double nodata,
    const std::string& description) {
  char** options = nullptr;
  options = CSLSetNameValue(options, "TILED", "YES");
  options = CSLSetNameValue(options, "BLOCKXSIZE", "512");
  options = CSLSetNameValue(options, "BLOCKYSIZE", "512");
  options = CSLSetNameValue(options, "COMPRESS", "ZSTD");
  options = CSLSetNameValue(options, "BIGTIFF", "YES");
  GDALDriver* driver = GetGDALDriverManager()->GetDriverByName("GTiff");
  GDALDataset* output = driver->Create(
      path.string().c_str(), info.width, info.height, 1, type, options);
  CSLDestroy(options);
  if (!output) throw std::runtime_error("Could not create " + path.string());
  output->SetGeoTransform(const_cast<double*>(info.geotransform.data()));
  output->SetProjection(info.projection.c_str());
  GDALRasterBand* band = output->GetRasterBand(1);
  band->SetNoDataValue(nodata);
  band->SetDescription(description.c_str());
  if (band->RasterIO(
          GF_Write, 0, 0, info.width, info.height, const_cast<void*>(values),
          info.width, info.height, type, 0, 0) != CE_None) {
    GDALClose(output);
    throw std::runtime_error("Could not write " + path.string());
  }
  GDALClose(output);
}

inline bool is_valid(int16_t value) {
  return value != NODATA_ELEV;
}

uint64_t validate_conditioned_bulkheads(
    const std::vector<int16_t>& elevation10,
    const std::vector<uint8_t>& hard) {
  uint64_t hard_count = 0;
  for (size_t index = 0; index < elevation10.size(); ++index) {
    if (!hard[index]) continue;
    ++hard_count;
    if (!is_valid(elevation10[index])) {
      throw std::runtime_error(
          "Five-cell bulkhead mask intersects DEM nodata");
    }
    if (elevation10[index] < BULKHEAD_STAGE10) {
      throw std::runtime_error(
          "DEM was not conditioned before graph construction: a bulkhead "
          "cell is below 7.5 ft NAVD88");
    }
  }
  if (!hard_count) {
    throw std::runtime_error("Five-cell bulkhead mask is empty");
  }
  std::cout << "Verified " << hard_count
            << " DEM-integrated bulkhead cells at or above 7.5 ft NAVD88\n";
  return hard_count;
}

std::vector<uint8_t> find_source_blocks(
    const std::vector<int16_t>& elevation10,
    const std::vector<uint8_t>& source_eligible,
    int width,
    int height,
    size_t minimum_cells = SOURCE_MIN_CELLS) {
  const size_t count = elevation10.size();
  std::vector<uint8_t> state(count, 0);
  std::vector<int32_t> component;
  uint64_t qualifying_components = 0;
  uint64_t qualifying_cells = 0;
  const auto add = [&](int32_t index, std::vector<int32_t>& queue) {
    state[index] = 1;
    queue.push_back(index);
  };

  for (int32_t seed = 0; seed < static_cast<int32_t>(count); ++seed) {
    if (state[seed] || !source_eligible[seed]) continue;
    component.clear();
    add(seed, component);
    for (size_t cursor = 0; cursor < component.size(); ++cursor) {
      const int32_t current = component[cursor];
      const int x = current % width;
      const int y = current / width;
      const std::array<int32_t, 4> neighbours = {
          x > 0 ? current - 1 : -1,
          x + 1 < width ? current + 1 : -1,
          y > 0 ? current - width : -1,
          y + 1 < height ? current + width : -1};
      for (const int32_t neighbour : neighbours) {
        if (neighbour < 0 || state[neighbour] ||
            !source_eligible[neighbour]) continue;
        add(neighbour, component);
      }
    }
    if (component.size() >= minimum_cells) {
      ++qualifying_components;
      qualifying_cells += component.size();
      for (const int32_t cell : component) state[cell] = 2;
    }
  }
  for (uint8_t& value : state) value = value == 2 ? 1 : 0;
  std::cout << "Qualified " << qualifying_components << " source components ("
            << qualifying_cells << " cells)\n";
  return state;
}

void assign_component(
    Dsu& dsu,
    int32_t root,
    int16_t stage10,
    std::vector<int16_t>& connection10) {
  for (int32_t cell = dsu.head[root]; cell >= 0; cell = dsu.next[cell]) {
    connection10[cell] = stage10;
  }
  dsu.head[root] = -1;
  dsu.tail[root] = -1;
}

int32_t unite(
    Dsu& dsu,
    int32_t a,
    int32_t b,
    int16_t stage10,
    std::vector<int16_t>& connection10) {
  int32_t root_a = dsu.find(a);
  int32_t root_b = dsu.find(b);
  if (root_a == root_b) return root_a;
  if (dsu.parent[root_a] > dsu.parent[root_b]) std::swap(root_a, root_b);

  const bool a_connected = dsu.connected[root_a];
  const bool b_connected = dsu.connected[root_b];
  dsu.parent[root_a] += dsu.parent[root_b];
  dsu.parent[root_b] = root_a;
  dsu.connected[root_a] = a_connected || b_connected;

  if (a_connected && !b_connected) {
    assign_component(dsu, root_b, stage10, connection10);
  } else if (!a_connected && b_connected) {
    assign_component(dsu, root_a, stage10, connection10);
  } else if (!a_connected && !b_connected && dsu.head[root_b] >= 0) {
    if (dsu.head[root_a] < 0) {
      dsu.head[root_a] = dsu.head[root_b];
      dsu.tail[root_a] = dsu.tail[root_b];
    } else {
      dsu.next[dsu.tail[root_a]] = dsu.head[root_b];
      dsu.tail[root_a] = dsu.tail[root_b];
    }
  }
  if (dsu.connected[root_a]) {
    dsu.head[root_a] = -1;
    dsu.tail[root_a] = -1;
  }
  dsu.head[root_b] = -1;
  dsu.tail[root_b] = -1;
  return root_a;
}

std::vector<int16_t> build_connection_stage(
    const std::vector<int16_t>& elevation10,
    const std::vector<uint8_t>& source,
    int width,
    int height) {
  const size_t count = elevation10.size();
  int16_t minimum = MODEL_MAX10;
  for (const int16_t value : elevation10) {
    if (is_valid(value) && value <= MODEL_MAX10) minimum = std::min(minimum, value);
  }
  std::vector<std::vector<int32_t>> buckets(MODEL_MAX10 - minimum + 1);
  for (int32_t index = 0; index < static_cast<int32_t>(count); ++index) {
    const int16_t value = elevation10[index];
    if (is_valid(value) && value <= MODEL_MAX10) {
      buckets[value - minimum].push_back(index);
    }
  }

  Dsu dsu(count);
  std::vector<int16_t> connection10(count, NO_CONNECTION);
  for (int16_t stage10 = minimum; stage10 <= MODEL_MAX10; ++stage10) {
    const auto& cells = buckets[stage10 - minimum];
    for (const int32_t cell : cells) {
      const bool seed = source[cell];
      dsu.parent[cell] = -1;
      dsu.connected[cell] = seed ? 1 : 0;
      if (seed) {
        connection10[cell] = stage10;
      } else {
        dsu.head[cell] = cell;
        dsu.tail[cell] = cell;
      }
    }
    for (const int32_t cell : cells) {
      const int x = cell % width;
      const int y = cell / width;
      if (x > 0 && dsu.parent[cell - 1] != INACTIVE) {
        unite(dsu, cell, cell - 1, stage10, connection10);
      }
      if (x + 1 < width && dsu.parent[cell + 1] != INACTIVE) {
        unite(dsu, cell, cell + 1, stage10, connection10);
      }
      if (y > 0 && dsu.parent[cell - width] != INACTIVE) {
        unite(dsu, cell, cell - width, stage10, connection10);
      }
      if (y + 1 < height && dsu.parent[cell + width] != INACTIVE) {
        unite(dsu, cell, cell + width, stage10, connection10);
      }
    }
    if ((stage10 - minimum) % 10 == 0 || stage10 == MODEL_MAX10) {
      std::cout << "Connected terrain through " << stage10 / 10.0 << " ft\n";
    }
  }
  return connection10;
}

std::vector<int32_t> build_zones(
    const std::vector<int16_t>& elevation10,
    const std::vector<int16_t>& connection10,
    const std::vector<uint8_t>& source,
    const std::vector<uint8_t>& grates,
    const std::vector<uint8_t>& hard,
    const std::vector<uint8_t>& developed,
    int width,
    int height,
    std::vector<ZoneSummary>& summaries) {
  const size_t count = elevation10.size();
  std::vector<int32_t> zone(count, -1);
  const int tiles_x = (width + CONTROL_VOLUME_SIZE_FT - 1) / CONTROL_VOLUME_SIZE_FT;
  const int tiles_y = (height + CONTROL_VOLUME_SIZE_FT - 1) / CONTROL_VOLUME_SIZE_FT;
  std::vector<int32_t> queue;
  queue.reserve(
      static_cast<size_t>(CONTROL_VOLUME_SIZE_FT) * CONTROL_VOLUME_SIZE_FT);

  const auto connection_bin = [&](int32_t cell) {
    const int16_t clipped =
        std::clamp(connection10[cell], HIST_MIN10, HIST_MAX10);
    return (clipped - HIST_MIN10) / CONNECTION_BIN10;
  };

  // A tile/bin lookup alone is not a hydraulic control volume: two pieces of
  // terrain on opposite sides of a bulkhead can share that lookup key without
  // sharing an edge. Build a separate four-neighbour component for every
  // tile/bin/material combination. This preserves the inexpensive 25-foot
  // finite volumes while preventing water from teleporting across a supplied
  // hard-structure line.
  for (int tile_y = 0; tile_y < tiles_y; ++tile_y) {
    const int y0 = tile_y * CONTROL_VOLUME_SIZE_FT;
    const int y1 = std::min(height, y0 + CONTROL_VOLUME_SIZE_FT);
    for (int tile_x = 0; tile_x < tiles_x; ++tile_x) {
      const int x0 = tile_x * CONTROL_VOLUME_SIZE_FT;
      const int x1 = std::min(width, x0 + CONTROL_VOLUME_SIZE_FT);
      for (int y = y0; y < y1; ++y) {
        for (int x = x0; x < x1; ++x) {
          const int32_t seed = y * width + x;
          if (connection10[seed] == NO_CONNECTION || zone[seed] >= 0) continue;

          const int seed_bin = connection_bin(seed);
          const uint8_t seed_material = hard[seed] ? 1 : 0;
          const int32_t zone_id = static_cast<int32_t>(summaries.size());
          summaries.emplace_back();
          summaries.back().connection10 = connection10[seed];
          queue.clear();
          queue.push_back(seed);
          zone[seed] = zone_id;

          for (size_t cursor = 0; cursor < queue.size(); ++cursor) {
            const int32_t cell = queue[cursor];
            const int cell_x = cell % width;
            const int cell_y = cell / width;
            ZoneSummary& summary = summaries[zone_id];
            summary.connection10 =
                std::max(summary.connection10, connection10[cell]);
            ++summary.cell_count;
            summary.source_cells += source[cell];
            summary.grate_cells += grates[cell];
            summary.hard_cells += hard[cell];
            summary.developed_cells += developed[cell];
            const int16_t clamped =
                std::clamp(elevation10[cell], HIST_MIN10, HIST_MAX10);
            ++summary.histogram[clamped - HIST_MIN10];

            const std::array<int32_t, 4> neighbours = {
                cell_x > x0 ? cell - 1 : -1,
                cell_x + 1 < x1 ? cell + 1 : -1,
                cell_y > y0 ? cell - width : -1,
                cell_y + 1 < y1 ? cell + width : -1};
            for (const int32_t neighbour : neighbours) {
              if (neighbour < 0 || zone[neighbour] >= 0 ||
                  connection10[neighbour] == NO_CONNECTION ||
                  connection_bin(neighbour) != seed_bin ||
                  (hard[neighbour] ? 1 : 0) != seed_material) {
                continue;
              }
              zone[neighbour] = zone_id;
              queue.push_back(neighbour);
            }
          }
        }
      }
    }
  }
  std::cout << "Built " << summaries.size()
            << " side-connected terrain control volumes ("
            << CONTROL_VOLUME_SIZE_FT << " ft spatial tiles, "
            << CONNECTION_BIN10 / 10.0 << " ft connection bins)\n";
  return zone;
}

void write_zones(
    const fs::path& path,
    const std::vector<ZoneSummary>& summaries) {
  std::ofstream stream(path);
  stream << "zone_id,connection10,cell_count,source_cells,grate_cells,hard_cells,developed_cells,hist_min10,hist_counts\n";
  for (size_t zone_id = 0; zone_id < summaries.size(); ++zone_id) {
    const ZoneSummary& row = summaries[zone_id];
    stream << zone_id << ',' << row.connection10 << ',' << row.cell_count << ','
           << row.source_cells << ',' << row.grate_cells << ',' << row.hard_cells
           << ',' << row.developed_cells << ',' << HIST_MIN10 << ',';
    for (int index = 0; index < HIST_BINS; ++index) {
      if (index) stream << ':';
      stream << row.histogram[index];
    }
    stream << '\n';
  }
}

void write_edges(
    const fs::path& path,
    const std::vector<int16_t>& elevation10,
    const std::vector<int32_t>& zone,
    int width,
    int height) {
  std::vector<uint64_t> samples;
  samples.reserve(zone.size() / 12);
  auto collect = [&](int32_t cell, int32_t neighbour) {
    const int32_t zone_a_raw = zone[cell];
    const int32_t zone_b_raw = zone[neighbour];
    if (zone_a_raw < 0 || zone_b_raw < 0 || zone_a_raw == zone_b_raw) return;
    const uint32_t zone_a = std::min(zone_a_raw, zone_b_raw);
    const uint32_t zone_b = std::max(zone_a_raw, zone_b_raw);
    if (zone_a >= (1u << 27) || zone_b >= (1u << 27)) {
      throw std::runtime_error("Too many zones for packed edge encoding");
    }
    const int16_t crest10 = std::clamp(
        std::max(elevation10[cell], elevation10[neighbour]),
        HIST_MIN10, HIST_MAX10);
    static_assert(HIST_BINS <= 1024, "Edge crest code requires more than 10 bits");
    const uint16_t crest_code = static_cast<uint16_t>(crest10 - HIST_MIN10);
    samples.push_back(
        (static_cast<uint64_t>(zone_a) << 37) |
        (static_cast<uint64_t>(zone_b) << 10) |
        crest_code);
  };
  for (int y = 0; y < height; ++y) {
    for (int x = 0; x < width; ++x) {
      const int32_t cell = y * width + x;
      if (x + 1 < width) collect(cell, cell + 1);
      if (y + 1 < height) collect(cell, cell + width);
    }
  }
  std::sort(samples.begin(), samples.end());
  std::ofstream stream(path);
  stream << "zone_a,zone_b,crest10,width_ft\n";
  size_t index = 0;
  while (index < samples.size()) {
    size_t end = index + 1;
    while (end < samples.size() && samples[end] == samples[index]) ++end;
    const uint64_t key = samples[index];
    const uint32_t zone_a = static_cast<uint32_t>(key >> 37);
    const uint32_t zone_b = static_cast<uint32_t>((key >> 10) & ((1ull << 27) - 1));
    const int16_t crest10 = static_cast<int16_t>((key & 0x3ff) + HIST_MIN10);
    stream << zone_a << ',' << zone_b << ',' << crest10 << ',' << end - index << '\n';
    index = end;
  }
  std::cout << "Aggregated " << samples.size() << " shared one-foot edge segments\n";
}

void write_manifest(
    const fs::path& path,
    const RasterInfo& info,
    size_t zone_count,
    uint64_t hard_count,
    size_t source_minimum) {
  std::ofstream stream(path);
  stream << "{\n"
         << "  \"schema\": \"north-wildwood-"
         << (info.cell_size_ft == 1.0 ? "one-foot" : "half-foot")
         << "-conditional-connectivity-graph-v1\",\n"
         << "  \"width\": " << info.width << ",\n"
         << "  \"height\": " << info.height << ",\n"
         << "  \"cellSizeFt\": " << info.cell_size_ft << ",\n"
         << "  \"sourceStageNavd88Ft\": 2.0,\n"
         << "  \"sourceMinComponentCells\": " << source_minimum << ",\n"
         << "  \"sourceConnectivity\": \"four-neighbour/shared-side only\",\n"
         << "  \"sourceBoundaryDefinition\": \"all unrounded conditioned DEM cells at or below 2.00 ft NAVD88 in four-neighbour components of at least 101 square feet; no manual source geometry\",\n"
         << "  \"bulkheadElevationNavd88Ft\": 7.5,\n"
         << "  \"bulkheadNominalWidthCells\": " << 21 / info.cell_size_ft << ",\n"
         << "  \"bulkheadPixelCount\": " << hard_count << ",\n"
         << "  \"bulkheadTerrainTreatment\": \"stitched into input DEM with GDAL before graph construction\",\n"
         << "  \"terrainKind\": \"bulkhead-conditioned bare earth; structures are not hydraulic walls\",\n"
         << "  \"nsi2026FirstFloorTerrainTreatment\": \"not burned; structure-impact thresholds only\",\n"
         << "  \"stormDrains\": \"disabled; not connectivity seeds and no exchange flow\",\n"
         << "  \"modelMaximumNavd88Ft\": 20.0,\n"
         << "  \"controlVolumeSizeFt\": " << CONTROL_VOLUME_SIZE_FT << ",\n"
         << "  \"connectionBinFt\": " << CONNECTION_BIN10 / 10.0 << ",\n"
         << "  \"controlVolumeConnectivity\": \"four-neighbour components within each tile/connection bin; hard structures isolated as barrier material\",\n"
         << "  \"zoneCount\": " << zone_count << ",\n"
         << "  \"geotransform\": [";
  for (size_t index = 0; index < info.geotransform.size(); ++index) {
    if (index) stream << ", ";
    stream << info.geotransform[index];
  }
  stream << "]\n}\n";
}

int main(int argc, char** argv) {
  try {
    GDALAllRegister();
    const Inputs inputs = parse_args(argc, argv);
    fs::create_directories(inputs.output);
    std::vector<int16_t> elevation10;
    std::vector<uint8_t> source_eligible;
    const RasterInfo info = read_dem(
        inputs.dem, elevation10, source_eligible);
    if (info.cell_size_ft == 0.5 && !inputs.connectivity_only) {
      throw std::runtime_error("The half-foot atlas requires --connectivity-only");
    }
    std::vector<uint8_t> hard = read_mask(inputs.hard, info);
    std::vector<uint8_t> developed = read_mask(inputs.developed, info);
    const uint64_t hard_count =
        validate_conditioned_bulkheads(elevation10, hard);
    const size_t source_minimum = std::ceil(
        SOURCE_MIN_CELLS / (info.cell_size_ft * info.cell_size_ft));
    std::vector<uint8_t> source = find_source_blocks(
        elevation10, source_eligible, info.width, info.height, source_minimum);
    std::vector<uint8_t>().swap(source_eligible);

    std::vector<int16_t> connection10 = build_connection_stage(
        elevation10, source, info.width, info.height);
    write_raw(inputs.output / "elevation10.raw", elevation10);
    write_raw(inputs.output / "connection10.raw", connection10);
    write_raw(inputs.output / "source_flag.raw", source);
    write_raw(inputs.output / "developed_flag.raw", developed);
    write_raw(inputs.output / "hard_flag.raw", hard);
    if (inputs.connectivity_only) {
      write_manifest(inputs.output / "graph_manifest.json", info, 0, hard_count, source_minimum);
      return 0;
    }
    std::vector<uint8_t> grates(elevation10.size(), 0);
    std::vector<ZoneSummary> summaries;
    std::vector<int32_t> zone = build_zones(
        elevation10, connection10, source, grates, hard,
        developed,
        info.width, info.height, summaries);

    write_raw(inputs.output / "zone_id.raw", zone);
    write_raw(inputs.output / "grate_flag.raw", grates);
    write_zones(inputs.output / "zones.csv", summaries);
    write_edges(inputs.output / "edges.csv", elevation10, zone, info.width, info.height);
    write_manifest(
        inputs.output / "graph_manifest.json",
        info,
        summaries.size(),
        hard_count, source_minimum);

    write_geotiff(
        inputs.output / "NorthWildwoodConditionedElevation10.tif",
        elevation10.data(), info, GDT_Int16, NODATA_ELEV,
        "bulkhead_conditioned_bare_earth_dem_navd88_decifeet");
    write_geotiff(
        inputs.output / "NorthWildwoodConnectionStage10.tif",
        connection10.data(), info, GDT_Int16, NO_CONNECTION,
        "first_equilibrium_connection_stage_navd88_decifeet");
    write_geotiff(
        inputs.output / "NorthWildwoodHydraulicZone.tif",
        zone.data(), info, GDT_Int32, -1,
        "hydraulic_zone_id");
    write_geotiff(
        inputs.output / "NorthWildwoodSourceBlocks.tif",
        source.data(), info, GDT_Byte, 0,
        "qualified_source_block_flag");
    write_geotiff(
        inputs.output / "NorthWildwoodBulkheads.tif",
        hard.data(), info, GDT_Byte, 0,
        "twenty_one_cell_bulkhead_7_5ft_navd88_flag");
    write_geotiff(
        inputs.output / "NorthWildwoodStormGrates.tif",
        grates.data(), info, GDT_Byte, 0,
        "storm_drain_disabled_flag");
    write_geotiff(
        inputs.output / "NorthWildwoodDevelopedUrban.tif",
        developed.data(), info, GDT_Byte, 0,
        "njdep_2015_type15_urban_developed_penalty_flag");
    std::cout << "Hydraulic graph complete\n";
    return 0;
  } catch (const std::exception& error) {
    std::cerr << "ERROR: " << error.what() << '\n';
    return 1;
  }
}
