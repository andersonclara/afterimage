#include <cstddef>

// Inputs are contiguous, L2-normalized doubles. Python owns all buffers.
extern "C" void scores(const double* rows, std::size_t n, std::size_t width,
                       std::size_t query, double* result) {
    const auto* needle = rows + width * query;
    for (std::size_t i = 0; i < n; ++i) {
        double sum = 0;
        for (std::size_t j = 0; j < width; ++j)
            sum += rows[i * width + j] * needle[j];
        result[i] = sum;
    }
}
