#include "solver.hpp"
#include <iostream>
#include <fstream>
#include <vector>
#include <string>
#include <chrono>
#include <numeric>
#include <algorithm>
#include <iomanip>
#include <sstream>

struct PuzzleData {
    std::string id;
    std::string grid_str;
    double rating;
};

struct PuzzleResult {
    bool solved;
    double time_us; // time in microseconds
    long long backtracks;
};

struct Stats {
    double min_val;
    double max_val;
    double mean_val;
    double median_val;
};

// Helper function to calculate statistics
Stats calculateStats(std::vector<double>& values) {
    if (values.empty()) {
        return {0.0, 0.0, 0.0, 0.0};
    }
    std::sort(values.begin(), values.end());
    double min_val = values.front();
    double max_val = values.back();
    double sum = std::accumulate(values.begin(), values.end(), 0.0);
    double mean_val = sum / values.size();
    double median_val = 0.0;
    if (values.size() % 2 == 0) {
        median_val = (values[values.size() / 2 - 1] + values[values.size() / 2]) / 2.0;
    } else {
        median_val = values[values.size() / 2];
    }
    return {min_val, max_val, mean_val, median_val};
}

Stats calculateStatsLong(std::vector<long long>& values) {
    std::vector<double> double_values(values.begin(), values.end());
    return calculateStats(double_values);
}

std::vector<PuzzleData> readPuzzles(const std::string& filepath) {
    std::vector<PuzzleData> puzzles;
    std::ifstream file(filepath);
    if (!file.is_open()) {
        std::cerr << "Warning: Could not open puzzle file " << filepath << "\n";
        return puzzles;
    }

    std::string line;
    while (std::getline(file, line)) {
        if (line.empty()) continue;
        
        std::stringstream ss(line);
        std::string id, grid_str;
        double rating = 0.0;
        
        if (ss >> id >> grid_str >> rating) {
            puzzles.push_back({id, grid_str, rating});
        }
    }
    return puzzles;
}

std::string formatStatsJSON(const std::string& category, int total, int solved, const Stats& time_stats, const Stats& backtrack_stats) {
    std::stringstream ss;
    double success_rate = (total > 0) ? (static_cast<double>(solved) / total * 100.0) : 0.0;
    
    ss << "  \"" << category << "\": {\n"
       << "    \"total\": " << total << ",\n"
       << "    \"solved\": " << solved << ",\n"
       << "    \"success_rate\": " << std::fixed << std::setprecision(1) << success_rate << ",\n"
       << "    \"time_us\": {\n"
       << "      \"min\": " << std::fixed << std::setprecision(1) << time_stats.min_val << ",\n"
       << "      \"max\": " << std::fixed << std::setprecision(1) << time_stats.max_val << ",\n"
       << "      \"mean\": " << std::fixed << std::setprecision(1) << time_stats.mean_val << ",\n"
       << "      \"median\": " << std::fixed << std::setprecision(1) << time_stats.median_val << "\n"
       << "    },\n"
       << "    \"backtracks\": {\n"
       << "      \"min\": " << std::fixed << std::setprecision(0) << backtrack_stats.min_val << ",\n"
       << "      \"max\": " << backtrack_stats.max_val << ",\n"
       << "      \"mean\": " << std::fixed << std::setprecision(1) << backtrack_stats.mean_val << ",\n"
       << "      \"median\": " << std::fixed << std::setprecision(0) << backtrack_stats.median_val << "\n"
       << "    }\n"
       << "  }";
    return ss.str();
}

void printCategoryHeader(const std::string& title) {
    std::cout << "\n====================================================================\n"
              << "  Difficulty: " << title << "\n"
              << "====================================================================\n"
              << std::left << std::setw(15) << "Metric" 
              << std::right << std::setw(12) << "Min" 
              << std::right << std::setw(12) << "Max" 
              << std::right << std::setw(12) << "Mean" 
              << std::right << std::setw(12) << "Median" << "\n"
              << "--------------------------------------------------------------------\n";
}

void printCategoryStats(const std::string& label, const Stats& stats, const std::string& suffix = "") {
    std::cout << std::left << std::setw(15) << label;
    
    std::stringstream s_min, s_max, s_mean, s_med;
    s_min << std::fixed << std::setprecision(1) << stats.min_val << suffix;
    s_max << std::fixed << std::setprecision(1) << stats.max_val << suffix;
    s_mean << std::fixed << std::setprecision(1) << stats.mean_val << suffix;
    s_med << std::fixed << std::setprecision(1) << stats.median_val << suffix;
    
    std::cout << std::right << std::setw(12) << s_min.str()
              << std::right << std::setw(12) << s_max.str()
              << std::right << std::setw(12) << s_mean.str()
              << std::right << std::setw(12) << s_med.str() << "\n";
}

int main() {
    std::cout << "Sudoku Solver Backtester Initialized.\n";
    std::cout << "Reading benchmark puzzles...\n";

    std::vector<std::string> categories = {"easy", "medium", "hard", "diabolical"};
    std::vector<std::string> filenames = {
        "data/benchmarks/easy.txt",
        "data/benchmarks/medium.txt",
        "data/benchmarks/hard.txt",
        "data/benchmarks/diabolical.txt"
    };

    std::stringstream json_out;
    json_out << "{\n";

    for (size_t i = 0; i < categories.size(); ++i) {
        std::string cat = categories[i];
        std::string path = filenames[i];

        std::vector<PuzzleData> puzzles = readPuzzles(path);
        if (puzzles.empty()) {
            std::cerr << "Skipping category " << cat << " (no puzzles found)\n";
            if (i < categories.size() - 1) {
                json_out << "  \"" << cat << "\": null,\n";
            } else {
                json_out << "  \"" << cat << "\": null\n";
            }
            continue;
        }

        std::vector<double> solve_times;
        std::vector<long long> backtrack_counts;
        int solved_count = 0;

        for (const auto& puzzle : puzzles) {
            SudokuSolver solver(puzzle.grid_str);
            
            auto start = std::chrono::high_resolution_clock::now();
            bool success = solver.solve();
            auto end = std::chrono::high_resolution_clock::now();

            if (success) {
                double duration = std::chrono::duration_cast<std::chrono::nanoseconds>(end - start).count() / 1000.0; // microseconds
                solve_times.push_back(duration);
                backtrack_counts.push_back(solver.getBacktrackCount());
                solved_count++;
            } else {
                // Solver failed or puzzle unsolvable
                solve_times.push_back(0.0);
                backtrack_counts.push_back(-1);
            }
        }

        // Calculate statistics for successful solves only
        std::vector<double> success_times;
        std::vector<long long> success_backtracks;
        for (size_t j = 0; j < solve_times.size(); ++j) {
            if (backtrack_counts[j] >= 0) {
                success_times.push_back(solve_times[j]);
                success_backtracks.push_back(backtrack_counts[j]);
            }
        }

        Stats time_stats = calculateStats(success_times);
        Stats backtrack_stats = calculateStatsLong(success_backtracks);

        // Print results to console
        printCategoryHeader(cat);
        printCategoryStats("Solve Time", time_stats, " us");
        printCategoryStats("Backtracks", backtrack_stats);
        std::cout << "--------------------------------------------------------------------\n"
                  << "  Success Rate: " << solved_count << "/" << puzzles.size() 
                  << " (" << std::fixed << std::setprecision(1) << (static_cast<double>(solved_count) / puzzles.size() * 100.0) << "%)\n"
                  << "====================================================================\n";

        // Append to JSON
        json_out << formatStatsJSON(cat, puzzles.size(), solved_count, time_stats, backtrack_stats);
        if (i < categories.size() - 1) {
            json_out << ",\n";
        } else {
            json_out << "\n";
        }
    }

    json_out << "}\n";

    // Save JSON output
    std::ofstream out_file("data/benchmarks/benchmark_results.json");
    if (out_file.is_open()) {
        out_file << json_out.str();
        out_file.close();
        std::cout << "\nBenchmark reports successfully written to 'data/benchmarks/benchmark_results.json'\n";
    } else {
        std::cerr << "\nError: Could not save benchmark results to JSON file.\n";
    }

    return 0;
}
