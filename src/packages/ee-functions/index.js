import upper from './upper';
import lower from './lower';
import url_encode from './url_encode.js';
import includes from './array-functions/includes.js';
import round from './round.js';
import max from './max.js';
import min from './min.js';
import ceil from './ceil.js';
import floor from './floor.js';
import abs from './abs.js';
import sqrt from './sqrt.js';
import pow from './pow.js';
import is_email from './is_email.js';
import is_date_between from './is_date_between.js';
import count from './count.js';
import count_nights from './count_nights.js';
import is_url from './is_url.js';
import is_empty from './is_empty.js';
import is_numeric from './is_numeric.js';
import is_null from './is_null.js';
import is_int from './is_int.js';
import is_float from './is_float.js';
import intval from './intval.js';
import floatval from './floatval.js';
import sum from './array-functions/sum.js';
import merge from './array-functions/merge.js';
import push from './array-functions/push.js';
import words_count from './words_count';
import is_time_between from './is_time_between.js';
import month from './month.js';
import year from './year.js';
import day from './day.js';
import week_day from './week_day.js';
import hour from './hour.js';
import date from './date.js';
import strtotime from './strtotime.js';
import number_format from './number_format.js';
import format_price from './format_price.js';
import format_date from './format_date.js';

const fns = {
    ceil, floor, round, abs, sqrt, pow, count, count_nights, is_date_between, is_time_between, min, max, is_empty, lower, upper, words_count,
    is_url, is_numeric, is_email, is_null, is_int, is_float, includes, intval, floatval, sum, merge, push,
    month, year, day, week_day, hour, date, strtotime, number_format, format_price, format_date, url_encode
};

export default fns;